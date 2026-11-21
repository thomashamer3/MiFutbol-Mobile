import { TestBed } from '@angular/core/testing';
import initSqlJs from 'sql.js/dist/sql-asm.js';
import type { BaseSqlJs, SqlJsStatic } from 'sql.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DatabaseService, ResultadoEjecucion } from '../database.service';
import { Fila } from '../mappers';
import { MIGRACION_1, MIGRACION_2, MIGRACION_3 } from '../schema';
import { CamisetaRepository } from './camiseta.repository';
import { CanchaRepository } from './cancha.repository';
import { PartidoRepository } from './partido.repository';

class FakeDatabase {
  ejecutadas: { sql: string; valores: unknown[] }[] = [];
  consultas: { sql: string; valores: unknown[] }[] = [];
  respuestas: Fila[][] = [];
  ultimoId = 1;

  async inicializar(): Promise<void> {
    return Promise.resolve();
  }

  async ejecutar(sql: string, valores: unknown[] = []): Promise<ResultadoEjecucion> {
    this.ejecutadas.push({ sql, valores });
    return { cambios: 1, ultimoId: this.ultimoId };
  }

  async consultar<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
    this.consultas.push({ sql, valores });
    return (this.respuestas.shift() ?? []) as T[];
  }

  async transaccion<T>(trabajo: () => Promise<T>): Promise<T> {
    return trabajo();
  }
}

function filaCancha(nombre: string): Fila {
  return {
    id: 5,
    uuid: 'cancha-5',
    nombre,
    telefono: '',
    direccion: '',
    localidad: '',
    latitud: null,
    longitud: null,
    tipo_cancha: '',
    superficie: '',
    techada_estado: 'NO SE',
    tiene_iluminacion: 0,
    horario_apertura_min: -1,
    horario_cierre_min: -1,
    precio_hora_dia_centavos: 0,
    precio_hora_noche_centavos: 0,
    tiene_vestuarios: 0,
    tiene_duchas: 0,
    tiene_buffet: 0,
    tiene_estacionamiento: 0,
    cantidad_canchas: 1,
    tiene_grabacion: 0,
    estado: '',
    descripcion: '',
    imagen_ruta: '',
    activa: 1,
    eliminado: 0,
    eliminado_en: null,
    creado_en: '2026-10-20T00:00:00.000Z',
    actualizado_en: '2026-10-20T00:00:00.000Z',
  };
}

function filaCamiseta(id: number, nombre: string): Fila {
  return {
    id,
    uuid: `camiseta-${id}`,
    nombre,
    color_principal: '',
    color_secundario: '',
    marca: '',
    modelo: '',
    temporada: '',
    estado_fisico: '',
    fecha_compra: '',
    costo_centavos: 0,
    observaciones: '',
    proveedor: '',
    fue_regalo: 0,
    regalo_de: '',
    imagen_ruta: '',
    predeterminada: 0,
    sorteada: 0,
    activa: 1,
    eliminado: 0,
    eliminado_en: null,
    creado_en: '2026-10-20T00:00:00.000Z',
    actualizado_en: '2026-10-20T00:00:00.000Z',
  };
}

function filaPartido(id: number): Fila {
  return {
    id,
    uuid: `partido-${id}`,
    cancha_id: 1,
    camiseta_id: 2,
    fecha_hora: '2026-10-20T00:00:00.000Z',
    goles: 2,
    asistencias: 1,
    resultado: 1,
    tipo_partido: 1,
    estado: 'finalizado',
    origen: 'local',
    eliminado: 0,
    creado_en: '2026-10-20T00:00:00.000Z',
    actualizado_en: '2026-10-20T00:00:00.000Z',
  };
}

describe('repositorios', () => {
  let db: FakeDatabase;

  beforeEach(() => {
    db = new FakeDatabase();
    TestBed.configureTestingModule({
      providers: [{ provide: DatabaseService, useValue: db }],
    });
  });

  it('crea una cancha y devuelve el registro leido', async () => {
    db.ultimoId = 5;
    db.respuestas = [[filaCancha('El Potrero')]];

    const repo = TestBed.inject(CanchaRepository);
    const cancha = await repo.crear({ nombre: 'El Potrero', localidad: 'Lanús' });

    expect(cancha.id).toBe(5);
    expect(cancha.nombre).toBe('El Potrero');
    expect(db.ejecutadas[0]?.sql).toContain('INSERT INTO cancha');
    expect(db.ejecutadas[0]?.valores).toContain('El Potrero');
  });

  it('actualiza una cancha combinando los cambios con el registro actual', async () => {
    db.respuestas = [[filaCancha('Vieja')], [filaCancha('Nueva')]];

    const repo = TestBed.inject(CanchaRepository);
    const cancha = await repo.actualizar(5, { nombre: 'Nueva' });

    expect(cancha.nombre).toBe('Nueva');
    expect(db.ejecutadas[0]?.sql).toContain('UPDATE cancha SET');
    expect(db.ejecutadas[0]?.valores[0]).toBe('Nueva');
  });

  it('sortea una camiseta reiniciando el ciclo cuando no quedan pendientes', async () => {
    db.respuestas = [[], [{ id: 7 }], [filaCamiseta(7, 'Suplente')]];

    const repo = TestBed.inject(CamisetaRepository);
    const camiseta = await repo.sortear();

    expect(camiseta?.id).toBe(7);
    expect(db.ejecutadas[0]?.sql).toContain('SET sorteada = 0');
    expect(db.ejecutadas[1]?.sql).toContain('SET sorteada = 1');
  });

  it('devuelve null si no hay camisetas activas para sortear', async () => {
    db.respuestas = [[], []];

    const repo = TestBed.inject(CamisetaRepository);
    expect(await repo.sortear()).toBeNull();
  });

  it('crea un partido y encola la sincronizacion en la misma transaccion', async () => {
    db.ultimoId = 9;
    db.respuestas = [[], [filaPartido(9)]];

    const repo = TestBed.inject(PartidoRepository);
    const partido = await repo.crear({
      canchaId: 1,
      camisetaId: 2,
      fechaHora: '2026-10-20T00:00:00.000Z',
      goles: 2,
      asistencias: 1,
      resultado: 1,
      tipoPartido: 1,
    });

    expect(partido.id).toBe(9);
    expect(db.ejecutadas[0]?.sql).toContain('INSERT INTO partido');
    expect(db.ejecutadas[1]?.sql).toContain('INSERT INTO sync_dirty');
    expect(db.ejecutadas[1]?.valores).toContain('upsert');
  });

  it('actualizar no toca el gasto si no cambian precio ni fecha, y no relee el partido', async () => {
    db.respuestas = [[filaPartido(9)]];

    const repo = TestBed.inject(PartidoRepository);
    const partido = await repo.actualizar(9, { goles: 4 });

    expect(partido.goles).toBe(4);
    expect(db.consultas).toHaveLength(1);
    expect(db.consultas.some((c) => c.sql.includes('financiamiento'))).toBe(false);
  });

  it('actualizar sincroniza el gasto si cambia el precio', async () => {
    db.respuestas = [[filaPartido(9)], []];

    const repo = TestBed.inject(PartidoRepository);
    await repo.actualizar(9, { precioCentavos: 5000 });

    expect(db.consultas.some((c) => c.sql.includes('FROM financiamiento'))).toBe(true);
    expect(db.ejecutadas.some((e) => e.sql.includes('INSERT INTO financiamiento'))).toBe(true);
  });
});

let SQL: SqlJsStatic;

/** DatabaseService mínimo sobre SQLite real para validar el SQL contra el esquema. */
class BaseReal {
  constructor(readonly db: BaseSqlJs) {}

  async ejecutar(sql: string, valores: unknown[] = []): Promise<ResultadoEjecucion> {
    this.db.run(sql, valores);
    const [cambios, ultimoId] = this.db.exec('SELECT changes(), last_insert_rowid();')[0]
      .values[0] as number[];
    return { cambios, ultimoId };
  }

  async consultar<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
    const sentencia = this.db.prepare(sql);
    sentencia.bind(valores);
    const filas: T[] = [];
    while (sentencia.step()) {
      filas.push(sentencia.getAsObject() as T);
    }
    sentencia.free();
    return filas;
  }

  async transaccion<T>(trabajo: () => Promise<T>): Promise<T> {
    return trabajo();
  }

  busquedaFtsDisponible(): boolean {
    return false;
  }
}

describe('repositorios sobre SQLite real', () => {
  let base: BaseReal;

  beforeAll(async () => {
    SQL = await initSqlJs();
  }, 60_000);

  beforeEach(() => {
    const sqlite = new SQL.Database();
    sqlite.exec(MIGRACION_1 + MIGRACION_2 + MIGRACION_3);
    sqlite.exec(
      "INSERT INTO cancha (uuid, nombre, creado_en, actualizado_en) VALUES ('c-1', 'El Potrero', '2026-01-01', '2026-01-01');" +
        "INSERT INTO camiseta (uuid, nombre, creado_en, actualizado_en) VALUES ('k-1', 'Titular', '2026-01-01', '2026-01-01');",
    );
    base = new BaseReal(sqlite);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: DatabaseService, useValue: base }] });
  });

  function insertarPartido(fecha: string): void {
    base.db.run(
      `INSERT INTO partido (uuid, cancha_id, camiseta_id, fecha_hora, goles, asistencias,
         resultado, tipo_partido, creado_en, actualizado_en)
       VALUES (lower(hex(randomblob(8))), 1, 1, ?, 1, 0, 1, 1, ?, ?);`,
      [fecha, fecha, fecha],
    );
  }

  it('pagina sin saltear partidos que comparten fecha_hora', async () => {
    for (let i = 0; i < 3; i += 1) {
      insertarPartido('2026-10-20T20:00:00.000Z');
    }
    insertarPartido('2026-10-19T20:00:00.000Z');

    const repo = TestBed.inject(PartidoRepository);
    const primera = await repo.listar({ limite: 2 });
    const ultimo = primera.at(-1)!;
    const segunda = await repo.listar({
      limite: 2,
      cursorFecha: ultimo.fechaHora,
      cursorId: ultimo.id,
    });

    expect(primera.map((p) => p.id)).toEqual([3, 2]);
    expect(segunda.map((p) => p.id)).toEqual([1, 4]);
    expect(primera[0].canchaNombre).toBe('El Potrero');
    expect(primera[0].camisetaNombre).toBe('Titular');
  });

  it('usoPorMes devuelve los últimos 24 meses en orden cronológico', async () => {
    // 30 meses: de 2024-01 a 2026-06.
    for (let i = 0; i < 30; i += 1) {
      const fecha = new Date(Date.UTC(2024, i, 15)).toISOString();
      insertarPartido(fecha);
    }

    const repo = TestBed.inject(CamisetaRepository);
    const uso = await repo.usoPorMes(1);

    expect(uso).toHaveLength(24);
    expect(uso[0].mes).toBe('2024-07');
    expect(uso.at(-1)?.mes).toBe('2026-06');
    expect(uso.every((punto) => punto.partidos === 1)).toBe(true);
  });
});
