import { TestBed } from '@angular/core/testing';
import initSqlJs from 'sql.js/dist/sql-asm.js';
import type { BaseSqlJs, SqlJsStatic } from 'sql.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DatabaseService, ResultadoEjecucion } from '../db/database.service';
import { PartidoRepository } from '../db/repositories/partido.repository';
import { MIGRACION_1, MIGRACION_2, MIGRACION_3 } from '../db/schema';
import { PocketBaseClient, filtroCursor, literalFiltro } from './pocketbase.client';
import { SyncService } from './sync.service';

let SQL: SqlJsStatic;

beforeAll(async () => {
  SQL = await initSqlJs();
}, 60_000);

/** DatabaseService mínimo sobre SQLite real: el bug del índice único sólo aparece con el esquema de verdad. */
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

function contar(base: BaseReal, sql: string): number {
  return Number(base.db.exec(sql)[0]?.values[0]?.[0] ?? 0);
}

describe('SyncService.sincronizar (SQLite real)', () => {
  let base: BaseReal;
  let sync: SyncService;
  let partidos: PartidoRepository;
  let guardar: ReturnType<typeof vi.spyOn>;
  let listar: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    const db = new SQL.Database();
    db.exec(MIGRACION_1 + MIGRACION_2 + MIGRACION_3);
    db.exec(
      "INSERT INTO cancha (uuid, nombre, creado_en, actualizado_en) VALUES ('c-1', 'El Potrero', '2026-01-01', '2026-01-01');" +
        "INSERT INTO camiseta (uuid, nombre, creado_en, actualizado_en) VALUES ('k-1', 'Titular', '2026-01-01', '2026-01-01');",
    );
    base = new BaseReal(db);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: DatabaseService, useValue: base }] });

    guardar = vi.spyOn(PocketBaseClient.prototype, 'guardar').mockResolvedValue({} as never);
    listar = vi.spyOn(PocketBaseClient.prototype, 'listar').mockResolvedValue([]);
    vi.spyOn(PocketBaseClient.prototype, 'listarEntidades').mockResolvedValue([]);
    vi.spyOn(PocketBaseClient.prototype, 'guardarEntidad').mockResolvedValue({} as never);

    sync = TestBed.inject(SyncService);
    sync.url.set('http://pb.local');
    sync.configurada.set(true);
    partidos = TestBed.inject(PartidoRepository);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    base.db.close();
  });

  function crearPartido(rival: string) {
    return partidos.crear({
      canchaId: 1,
      camisetaId: 1,
      fechaHora: '2026-10-20T20:00:00.000Z',
      goles: 1,
      asistencias: 0,
      resultado: 1,
      tipoPartido: 1,
      rivalNombre: rival,
    });
  }

  it('sube, se edita y vuelve a subir el mismo partido sin chocar con el índice único', async () => {
    const partido = await crearPartido('Los Pibes');

    await sync.sincronizar();
    expect(sync.error()).toBeNull();

    await partidos.actualizar(partido.id, { goles: 3 });
    await sync.sincronizar();

    expect(sync.error()).toBeNull();
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(0);
    expect(sync.pendientes()).toBe(0);
  });

  it('un partido que falla no corta la cola ni la descarga', async () => {
    await crearPartido('Falla');
    await crearPartido('Sube');
    guardar.mockImplementation(async (_url: string, _token: string, datos: { rival: string }) => {
      if (datos.rival === 'Falla') {
        throw new Error('500');
      }
      return {} as never;
    });

    await sync.sincronizar();

    expect(sync.error()).toBe('1 partido no se pudo subir; se reintentará.');
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(listar).toHaveBeenCalled();
    expect(contar(base, "SELECT COUNT(*) FROM sync_dirty WHERE estado = 'error';")).toBe(1);
    expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(1);
  });

  it('una fila que vuelve a fallar reemplaza la fila de error anterior', async () => {
    const partido = await crearPartido('Falla');
    guardar.mockRejectedValue(new Error('500'));
    await sync.sincronizar();

    // Edición nueva: fila 'pendiente' junto a la 'error' (aún en espera) del mismo
    // uuid/operación. Al fallar, pasar a 'error' chocaba con el índice único.
    await partidos.actualizar(partido.id, { goles: 2 });
    expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(2);
    await sync.sincronizar();

    expect(sync.error()).toContain('no se pudo subir');
    expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(1);
  });

  it('guarda el cursor y el último id de cada página descargada', async () => {
    listar.mockResolvedValueOnce([
      { id: 'r1', uuid: '', updated: '2026-11-01 10:00:00.000Z' },
      { id: 'r2', uuid: '', updated: '2026-11-01 10:00:00.000Z' },
    ] as never);

    await sync.sincronizar();

    const ajustes = base.db.exec(
      "SELECT clave, valor FROM settings WHERE clave LIKE 'sync_cursor%' ORDER BY clave;",
    )[0].values;
    expect(ajustes).toEqual([
      ['sync_cursor', '2026-11-01 10:00:00.000Z'],
      ['sync_cursor_id', 'r2'],
    ]);
  });
});

describe('filtro de cursor de PocketBase', () => {
  it('desempata por id cuando varios registros comparten `updated`', () => {
    expect(filtroCursor('', '')).toBe('');
    expect(filtroCursor('2026-11-01', '')).toBe('updated > "2026-11-01"');
    expect(filtroCursor('2026-11-01', 'abc')).toBe(
      '(updated > "2026-11-01" || (updated = "2026-11-01" && id > "abc"))',
    );
  });

  it('no deja que un valor cierre la comilla del literal', () => {
    expect(literalFiltro('x" || owner != "')).toBe('"x\\" || owner != \\""');
    expect(literalFiltro('x\\')).toBe('"x"');
  });
});
