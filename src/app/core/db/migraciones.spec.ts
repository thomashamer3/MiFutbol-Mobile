import initSqlJs from 'sql.js/dist/sql-asm.js';
import type { BaseSqlJs, SqlJsStatic } from 'sql.js';
import { beforeAll, describe, expect, it } from 'vitest';

import { aInputFechaHora } from '../utils/fechas';

import {
  INDICES_ESQUEMA,
  MARCAR_VERSION_1,
  MARCAR_VERSION_2,
  MARCAR_VERSION_3,
  MARCAR_VERSION_4,
  MARCAR_VERSION_5,
  MIGRACION_1,
  MIGRACION_2,
  MIGRACION_3,
  MIGRACION_4,
  MIGRACION_4_FTS,
  MIGRACION_5,
  PRAGMAS,
  TABLAS_MIGRACION_1,
} from './schema';

let SQL: SqlJsStatic;

beforeAll(async () => {
  // Build asm.js: no requiere leer el .wasm desde disco en el entorno de tests.
  SQL = await initSqlJs();
}, 60_000);

function crearBase(): BaseSqlJs {
  const db = new SQL.Database();
  db.exec(PRAGMAS.join('\n'));
  return db;
}

function valor(db: BaseSqlJs, sql: string): unknown {
  return db.exec(sql)[0]?.values[0]?.[0];
}

function nombres(db: BaseSqlJs, tipo: string): string[] {
  const filas = db.exec('SELECT name FROM sqlite_master WHERE type = \'' + tipo + '\';');
  return (filas[0]?.values ?? []).map((fila) => String(fila[0]));
}

function migrarHastaV3(db: BaseSqlJs): void {
  db.exec(MIGRACION_1 + '\n' + MARCAR_VERSION_1);
  db.exec(MIGRACION_2 + '\n' + MARCAR_VERSION_2);
  db.exec(MIGRACION_3 + '\n' + MARCAR_VERSION_3);
}

const SQL_CANCHA =
  "INSERT INTO cancha (uuid, nombre, creado_en, actualizado_en) VALUES ('c-1', 'El Potrero', '2026-01-01', '2026-01-01');";
const SQL_CAMISETA =
  "INSERT INTO camiseta (uuid, nombre, creado_en, actualizado_en) VALUES ('k-1', 'Titular', '2026-01-01', '2026-01-01');";

describe('esquema real ejecutado en SQLite (sql.js)', () => {
  it('aplica los PRAGMAs en el orden correcto sobre una base nueva', () => {
    const db = crearBase();

    expect(valor(db, 'PRAGMA page_size;')).toBe(4096);
    // 2 = INCREMENTAL: quedó grabado en la cabecera al crear la base vacía.
    expect(valor(db, 'PRAGMA auto_vacuum;')).toBe(2);
    expect(valor(db, 'PRAGMA journal_mode;')).toBe('wal');
    expect(valor(db, 'PRAGMA foreign_keys;')).toBe(1);

    db.close();
  });

  it('crea todas las tablas de V1 y graba user_version = 1', () => {
    const db = crearBase();
    db.exec(MIGRACION_1 + '\n' + MARCAR_VERSION_1);

    expect(valor(db, 'PRAGMA user_version;')).toBe(1);
    const tablas = nombres(db, 'table');
    for (const tabla of TABLAS_MIGRACION_1) {
      expect(tablas).toContain(tabla);
    }

    db.close();
  });

  it('migra a V2 y V3 con sus tablas, índices y CHECKs', () => {
    const db = crearBase();
    migrarHastaV3(db);

    expect(valor(db, 'PRAGMA user_version;')).toBe(3);
    expect(nombres(db, 'table')).toContain('sync_conflictos');
    expect(nombres(db, 'table')).toContain('presupuesto');
    expect(nombres(db, 'index')).toContain('idx_sync_conflicto_uuid');
    expect(nombres(db, 'index')).not.toContain('idx_presupuesto_mes');

    db.exec("INSERT INTO presupuesto (uuid, mes, monto_centavos, creado_en, actualizado_en) VALUES ('p-1', '2026-10', 50000, '2026-01-01', '2026-01-01');");
    expect(() =>
      db.exec("INSERT INTO presupuesto (uuid, mes, monto_centavos, creado_en, actualizado_en) VALUES ('p-2', '2026-11', -1, '2026-01-01', '2026-01-01');"),
    ).toThrow();

    db.close();
  });

  it('aplica los índices complementarios de forma idempotente y los usa el planner', () => {
    const db = crearBase();
    migrarHastaV3(db);

    db.exec(INDICES_ESQUEMA.join('\n'));
    db.exec(INDICES_ESQUEMA.join('\n'));

    const indices = nombres(db, 'index');
    for (const sentencia of INDICES_ESQUEMA) {
      const nombre = /INDEX IF NOT EXISTS (\w+)/.exec(sentencia)?.[1];
      expect(nombre).toBeTruthy();
      expect(indices).toContain(nombre);
    }

    const filas = db.exec(
      "EXPLAIN QUERY PLAN SELECT id FROM partido WHERE eliminado = 0 AND estado = 'finalizado' ORDER BY fecha_hora DESC, id DESC LIMIT 50;",
    );
    const detalle = (filas[0]?.values ?? []).map((fila) => String(fila[3])).join(' | ');
    expect(detalle).toContain('idx_partido_estado_fecha');

    db.close();
  });

  it('V5 agrega sync_base/sync_payload, normaliza fecha_hora mezclada y encola los finalizados', () => {
    const db = crearBase();
    migrarHastaV3(db);
    db.exec([...MIGRACION_4, MARCAR_VERSION_4].join('\n'));
    db.exec(SQL_CANCHA);
    db.exec(SQL_CAMISETA);
    const fechas: [string, string, string][] = [
      ['p-utc', '2026-10-20T20:00:00.000Z', 'finalizado'],
      ['p-offset', '2026-10-20T18:00:00-03:00', 'finalizado'],
      ['p-espacio', '2026-10-20 21:30:00', 'finalizado'],
      ['p-segundos', '2026-10-20T21:30:15', 'finalizado'],
      ['p-local', '2026-10-20T21:30', 'finalizado'],
      ['p-dia', '2026-10-20', 'borrador'],
    ];
    for (const [uuid, fecha, estado] of fechas) {
      db.run(
        "INSERT INTO partido (uuid, cancha_id, camiseta_id, fecha_hora, estado, creado_en, actualizado_en) VALUES (?, 1, 1, ?, ?, 'x', '2026-10-21T00:00:00.000Z');",
        [uuid, fecha, estado],
      );
    }
    db.exec(
      "INSERT INTO sync_dirty (uuid, operacion, estado, creado_en, actualizado_en) VALUES ('p-dia', 'upsert', 'pendiente', 'x', 'x');" +
        "INSERT INTO settings (clave, valor) VALUES ('sync_cursor', '2026-11-01'), ('sync_cursor_camisetas_id', 'r1');",
    );

    db.exec([...MIGRACION_5, MARCAR_VERSION_5].join('\n'));

    expect(valor(db, 'PRAGMA user_version;')).toBe(5);
    const fecha = (uuid: string) => valor(db, `SELECT fecha_hora FROM partido WHERE uuid = '${uuid}';`);
    // Lo que tenía zona pasa a la hora local del dispositivo; lo demás se recorta.
    expect(fecha('p-utc')).toBe(aInputFechaHora('2026-10-20T20:00:00.000Z'));
    expect(fecha('p-offset')).toBe(aInputFechaHora('2026-10-20T18:00:00-03:00'));
    expect(fecha('p-espacio')).toBe('2026-10-20T21:30');
    expect(fecha('p-segundos')).toBe('2026-10-20T21:30');
    expect(fecha('p-local')).toBe('2026-10-20T21:30');
    expect(fecha('p-dia')).toBe('2026-10-20T00:00');
    expect(
      valor(db, "SELECT COUNT(*) FROM partido WHERE fecha_hora NOT GLOB '????-??-??T??:??';"),
    ).toBe(0);

    for (const tabla of ['cancha', 'camiseta', 'botin', 'partido']) {
      const columnas = (db.exec(`PRAGMA table_info(${tabla});`)[0]?.values ?? []).map((fila) => fila[1]);
      expect(columnas).toEqual(expect.arrayContaining(['sync_base', 'sync_payload']));
    }
    // El servidor v2 arranca vacío: los 5 finalizados se encolan y el borrador sale de la cola.
    expect(valor(db, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(5);
    expect(valor(db, "SELECT COUNT(*) FROM sync_dirty WHERE uuid = 'p-dia';")).toBe(0);
    expect(valor(db, "SELECT COUNT(*) FROM settings WHERE clave LIKE 'sync_cursor%';")).toBe(0);

    db.close();
  });

  it('V4 limpia índices redundantes, pasa nombres a NOCASE y filtra el trigger FTS por columna', () => {
    const db = crearBase();
    migrarHastaV3(db);
    // Base V3 existente: tenía los índices que ya no crea MIGRACION_1/3.
    db.exec(`CREATE INDEX idx_partido_uuid ON partido(uuid);
      CREATE INDEX idx_foto_entidad ON foto(entidad_tipo, entidad_id);
      CREATE INDEX idx_presupuesto_mes ON presupuesto(mes);
      CREATE INDEX idx_recordatorio_fecha ON recordatorio(fecha_hora) WHERE completado = 0;
      DROP INDEX idx_camiseta_vigente;
      CREATE INDEX idx_camiseta_vigente ON camiseta(nombre) WHERE eliminado = 0;`);
    db.exec(SQL_CANCHA);
    db.exec(SQL_CAMISETA);
    db.exec(
      "INSERT INTO partido (uuid, cancha_id, camiseta_id, fecha_hora, creado_en, actualizado_en) VALUES ('p-1', 1, 1, '2026-10-20T12:00:00.000Z', '2026-10-20', '2026-10-20');",
    );
    db.exec(
      "INSERT INTO sync_dirty (uuid, operacion, estado, creado_en, actualizado_en) VALUES ('p-1', 'upsert', 'hecho', 'x', 'x'), ('p-1', 'upsert', 'pendiente', 'x', 'x');",
    );

    const v4 = [...MIGRACION_4, ...MIGRACION_4_FTS, MARCAR_VERSION_4].join('\n');
    db.exec(v4);
    db.exec(v4); // idempotente

    expect(valor(db, 'PRAGMA user_version;')).toBe(4);
    const indices = nombres(db, 'index');
    for (const borrado of ['idx_partido_uuid', 'idx_foto_entidad', 'idx_presupuesto_mes', 'idx_recordatorio_fecha']) {
      expect(indices).not.toContain(borrado);
    }
    expect(valor(db, "SELECT sql FROM sqlite_master WHERE name = 'idx_camiseta_vigente';")).toContain(
      'COLLATE NOCASE',
    );
    const plan = db.exec(
      'EXPLAIN QUERY PLAN SELECT id FROM camiseta WHERE eliminado = 0 ORDER BY nombre COLLATE NOCASE;',
    );
    expect((plan[0]?.values ?? []).map((fila) => String(fila[3])).join(' | ')).toContain(
      'idx_camiseta_vigente',
    );
    expect(valor(db, "SELECT COUNT(*) FROM sync_dirty WHERE estado = 'hecho';")).toBe(0);
    expect(valor(db, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(1);

    // sql.js no trae FTS5: sin la tabla partido_fts el trigger falla si se
    // dispara, así se ve qué UPDATE lo dispara y cuál no.
    expect(() => db.exec('UPDATE partido SET favorito = 1, eliminado = 0 WHERE id = 1;')).not.toThrow();
    expect(() => db.exec("UPDATE partido SET rival_nombre = 'Otro' WHERE id = 1;")).toThrow(
      /partido_fts/,
    );

    db.close();
  });

  it('respeta claves foráneas, CHECKs e índice único parcial', () => {
    const db = crearBase();
    migrarHastaV3(db);

    db.exec(SQL_CANCHA);
    db.exec(SQL_CAMISETA);

    expect(() =>
      db.exec(
        "INSERT INTO partido (uuid, cancha_id, camiseta_id, fecha_hora, creado_en, actualizado_en) VALUES ('p-1', 999, 1, '2026-10-20T12:00:00.000Z', '2026-10-20', '2026-10-20');",
      ),
    ).toThrow();

    expect(() =>
      db.exec(
        "INSERT INTO partido (uuid, cancha_id, camiseta_id, fecha_hora, resultado, creado_en, actualizado_en) VALUES ('p-2', 1, 1, '2026-10-20T12:00:00.000Z', 9, '2026-10-20', '2026-10-20');",
      ),
    ).toThrow();

    expect(() =>
      db.exec(
        "INSERT INTO partido (uuid, cancha_id, camiseta_id, fecha_hora, resultado, creado_en, actualizado_en) VALUES ('p-3', 1, 1, '2026-10-20T12:00:00.000Z', 3, '2026-10-20', '2026-10-20');",
      ),
    ).not.toThrow();
    expect(valor(db, 'SELECT COUNT(*) FROM partido;')).toBe(1);

    db.exec('UPDATE camiseta SET predeterminada = 1 WHERE id = 1;');
    expect(() =>
      db.exec(
        "INSERT INTO camiseta (uuid, nombre, predeterminada, creado_en, actualizado_en) VALUES ('k-2', 'Otra', 1, '2026-01-01', '2026-01-01');",
      ),
    ).toThrow();
    db.exec('UPDATE camiseta SET eliminado = 1 WHERE id = 1;');
    expect(() =>
      db.exec(
        "INSERT INTO camiseta (uuid, nombre, predeterminada, creado_en, actualizado_en) VALUES ('k-3', 'Otra mas', 1, '2026-01-01', '2026-01-01');",
      ),
    ).not.toThrow();

    db.close();
  });

  it('recupera una base con tablas creadas pero sin user_version', () => {
    const db = crearBase();
    // Simula una migración que murió antes de grabar la versión.
    db.exec(MIGRACION_1);
    expect(valor(db, 'PRAGMA user_version;')).toBe(0);

    // La recuperación del servicio sólo marca la versión cuando ya están todas.
    db.exec(MARCAR_VERSION_1);
    expect(valor(db, 'PRAGMA user_version;')).toBe(1);
    expect(nombres(db, 'table')).toContain('partido');

    // Y el esquema sigue usable después de la recuperación.
    db.exec(SQL_CANCHA);
    db.exec(SQL_CAMISETA);
    expect(valor(db, 'SELECT COUNT(*) FROM cancha;')).toBe(1);

    db.close();
  });

  it('conserva esquema, datos y versión al exportar y reabrir el archivo', () => {
    const db = crearBase();
    migrarHastaV3(db);
    db.exec(INDICES_ESQUEMA.join('\n'));
    db.exec(SQL_CANCHA);
    db.exec(SQL_CAMISETA);
    db.exec(
      "INSERT INTO partido (uuid, cancha_id, camiseta_id, fecha_hora, goles, creado_en, actualizado_en) VALUES ('p-1', 1, 1, '2026-10-20T12:00:00.000Z', 2, '2026-10-20', '2026-10-20');",
    );

    const bytes = db.export();
    db.close();

    const reabierta = new SQL.Database(bytes);
    expect(valor(reabierta, 'PRAGMA user_version;')).toBe(3);
    expect(valor(reabierta, 'SELECT COUNT(*) FROM partido;')).toBe(1);
    expect(valor(reabierta, 'SELECT goles FROM partido LIMIT 1;')).toBe(2);
    expect(nombres(reabierta, 'index')).toContain('idx_partido_estado_fecha');
    reabierta.close();
  });
});
