import { TestBed } from '@angular/core/testing';
import initSqlJs from 'sql.js/dist/sql-asm.js';
import type { BaseSqlJs, SqlJsStatic } from 'sql.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { DatabaseService, ResultadoEjecucion } from '../db/database.service';
import { CamisetaRepository } from '../db/repositories/camiseta.repository';
import { PartidoRepository } from '../db/repositories/partido.repository';
import { MIGRACION_1, MIGRACION_2, MIGRACION_3, MIGRACION_4, MIGRACION_5 } from '../db/schema';
import botin from './fixtures-v2/botin.json';
import camiseta from './fixtures-v2/camiseta.json';
import cancha from './fixtures-v2/cancha.json';
import partido from './fixtures-v2/partido.json';
import partidoClavesExtra from './fixtures-v2/partido_claves_extra.json';
import partidoLapida from './fixtures-v2/partido_lapida.json';
import partidoMin from './fixtures-v2/partido_min.json';
import {
  CuerpoPB,
  PocketBaseClient,
  PocketBaseError,
  RegistroPB,
  filtroCursor,
  literalFiltro,
} from './pocketbase.client';
import { SyncService } from './sync.service';

// En el runner de tests no hay localStorage: `@capacitor/preferences` lo usa y
// por eso se reemplaza por un doble en memoria.
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async () => ({ value: null }),
    set: async () => undefined,
    remove: async () => undefined,
  },
}));

let SQL: SqlJsStatic;

beforeAll(async () => {
  SQL = await initSqlJs();
}, 60_000);

/** DatabaseService mínimo sobre SQLite real: el sync depende del esquema de verdad. */
class BaseReal {
  constructor(readonly db: BaseSqlJs) {}

  async ejecutar(sql: string, valores: unknown[] = []): Promise<ResultadoEjecucion> {
    this.db.run(sql, valores as never);
    const [cambios, ultimoId] = this.db.exec('SELECT changes(), last_insert_rowid();')[0]
      .values[0] as number[];
    return { cambios, ultimoId };
  }

  async consultar<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
    const sentencia = this.db.prepare(sql);
    sentencia.bind(valores as never);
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

function valor(base: BaseReal, sql: string): unknown {
  return base.db.exec(sql)[0]?.values[0]?.[0];
}

function contar(base: BaseReal, sql: string): number {
  return Number(valor(base, sql) ?? 0);
}

type Fixture = Omit<RegistroPB, 'id' | 'owner' | 'updated'>;

let orden = 0;
/** Registro tal como lo devuelve PB: el fixture más id, owner y updated. */
function registro(fixture: Fixture, cambios: Partial<Fixture> = {}): RegistroPB {
  orden += 1;
  return {
    ...fixture,
    ...cambios,
    id: `r${String(orden).padStart(14, '0')}`,
    owner: 'u1',
    updated: `2026-11-25 10:00:${String(orden % 60).padStart(2, '0')}.000Z`,
  };
}

describe('SyncService (SQLite real, contrato v2)', () => {
  let base: BaseReal;
  let sync: SyncService;
  let partidos: PartidoRepository;
  /** Lo que devuelve la próxima bajada de cada colección (se consume al leerla). */
  let remotos: Record<string, RegistroPB[]>;
  let listar: MockInstance<PocketBaseClient['listar']>;
  let buscar: MockInstance<PocketBaseClient['buscarPorUuid']>;
  let crear: MockInstance<PocketBaseClient['crear']>;
  let actualizar: MockInstance<PocketBaseClient['actualizar']>;
  let authRefresh: MockInstance<PocketBaseClient['authRefresh']>;

  beforeEach(() => {
    const db = new SQL.Database();
    db.exec([MIGRACION_1, MIGRACION_2, MIGRACION_3, ...MIGRACION_4, ...MIGRACION_5].join('\n'));
    base = new BaseReal(db);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: DatabaseService, useValue: base }] });

    remotos = {};
    listar = vi
      .spyOn(PocketBaseClient.prototype, 'listar')
      .mockImplementation(async (_url: string, _token: string, coleccion: string) => {
        const items = remotos[coleccion] ?? [];
        remotos[coleccion] = [];
        return items;
      });
    buscar = vi.spyOn(PocketBaseClient.prototype, 'buscarPorUuid').mockResolvedValue(null);
    crear = vi
      .spyOn(PocketBaseClient.prototype, 'crear')
      .mockImplementation(async (_url: string, _token: string, _coleccion: string, cuerpo: CuerpoPB) =>
        registro(cuerpo),
      );
    actualizar = vi
      .spyOn(PocketBaseClient.prototype, 'actualizar')
      .mockImplementation(
        async (_url: string, _token: string, _coleccion: string, _id: string, cuerpo: CuerpoPB) =>
          registro(cuerpo),
      );
    authRefresh = vi
      .spyOn(PocketBaseClient.prototype, 'authRefresh')
      .mockResolvedValue({ token: '', userId: '' });

    sync = TestBed.inject(SyncService);
    sync.url.set('http://pb.local');
    sync.configurada.set(true);
    partidos = TestBed.inject(PartidoRepository);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    base.db.close();
  });

  function subidos(coleccion: string): CuerpoPB[] {
    return crear.mock.calls.filter((llamada) => llamada[2] === coleccion).map((llamada) => llamada[3] as CuerpoPB);
  }

  function idDe(tabla: string, uuid: string): number {
    return Number(valor(base, `SELECT id FROM ${tabla} WHERE uuid = '${uuid}';`));
  }

  describe('fixtures', () => {
    it('serializar(parsear(F)) == F para cada fixture, con las relaciones por uuid', async () => {
      remotos = {
        canchas_sync: [registro(cancha)],
        camisetas_sync: [registro(camiseta)],
        botines_sync: [registro(botin)],
        partidos_sync: [registro(partido), registro(partidoMin), registro(partidoClavesExtra)],
      };
      await sync.sincronizar();
      expect(sync.error()).toBeNull();
      // Lo aplicado quedó acordado: nada que subir.
      expect(crear).not.toHaveBeenCalled();
      expect(actualizar).not.toHaveBeenCalled();
      expect(sync.pendientes()).toBe(0);

      const p = base.db.exec(
        `SELECT cancha_id, camiseta_id, botin_id, fecha_hora, clima, tarjeta, estado_cancha,
                formato_partido, precio_centavos, estado, origen
         FROM partido WHERE uuid = '${partido.uuid}';`,
      )[0].values[0];
      expect(p).toEqual([
        idDe('cancha', cancha.uuid),
        idDe('camiseta', camiseta.uuid),
        idDe('botin', botin.uuid),
        '2026-11-22T21:30',
        3,
        2,
        2,
        'Futbol 7',
        650000,
        'finalizado',
        'sync',
      ]);

      // "Subir todos" con el servidor vacío vuelve a crear cada registro: debe ser el fixture.
      await sync.subirTodos();
      expect(sync.error()).toBeNull();
      const porUuid = new Map(crear.mock.calls.map((llamada) => [(llamada[3] as CuerpoPB).uuid, llamada[3]]));
      for (const fixture of [cancha, camiseta, botin, partido, partidoMin, partidoClavesExtra]) {
        expect({ ...(porUuid.get(fixture.uuid) as CuerpoPB), owner: undefined }).toEqual(fixture);
      }
      // Las filas "Sin cancha"/"Sin camiseta" nunca viajan.
      expect([...porUuid.keys()].some((uuid) => uuid.startsWith('local-'))).toBe(false);
    });

    it('una relación que todavía no existe queda pendiente, se preserva y se resuelve al llegar', async () => {
      remotos = { partidos_sync: [registro(partido)] };
      await sync.sincronizar();
      const sinCancha = Number(valor(base, `SELECT cancha_id FROM partido WHERE uuid = '${partido.uuid}';`));
      expect(valor(base, `SELECT uuid FROM cancha WHERE id = ${sinCancha};`)).toBe('local-sin-cancha');
      expect(valor(base, `SELECT botin_id FROM partido WHERE uuid = '${partido.uuid}';`)).toBeNull();

      await sync.subirTodos();
      expect({ ...subidos('partidos_sync')[0], owner: undefined }).toEqual(partido);

      remotos = { canchas_sync: [registro(cancha)], botines_sync: [registro(botin)] };
      await sync.sincronizar();
      expect(valor(base, `SELECT cancha_id FROM partido WHERE uuid = '${partido.uuid}';`)).toBe(
        idDe('cancha', cancha.uuid),
      );
      expect(valor(base, `SELECT botin_id FROM partido WHERE uuid = '${partido.uuid}';`)).toBe(
        idDe('botin', botin.uuid),
      );
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(0);
    });

    it('la lápida borra (papelera) sin encolar nada', async () => {
      remotos = { partidos_sync: [registro(partido)] };
      await sync.sincronizar();
      remotos = { partidos_sync: [registro(partidoLapida)] };
      await sync.sincronizar();

      const fila = base.db.exec(
        `SELECT eliminado, sync_base, sync_payload, actualizado_en FROM partido WHERE uuid = '${partido.uuid}';`,
      )[0].values[0];
      expect(fila).toEqual([1, partidoLapida.updated_at_client, '{}', partidoLapida.updated_at_client]);
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(0);
      expect(crear).not.toHaveBeenCalled();
      expect(actualizar).not.toHaveBeenCalled();
    });

    it('borrar localmente sube la lápida con GET previo y PATCH', async () => {
      remotos = { partidos_sync: [registro(partido)] };
      await sync.sincronizar();
      await partidos.eliminar(idDe('partido', partido.uuid));
      const enServidor = registro(partido);
      buscar.mockImplementation(async (_u: string, _t: string, coleccion: string) =>
        coleccion === 'partidos_sync' ? enServidor : null,
      );

      await sync.sincronizar();

      expect(sync.error()).toBeNull();
      expect(actualizar).toHaveBeenCalledTimes(1);
      const [, , coleccion, id, cuerpo] = actualizar.mock.calls[0] as [string, string, string, string, CuerpoPB];
      expect(coleccion).toBe('partidos_sync');
      expect(id).toBe(enServidor.id);
      expect(cuerpo).toMatchObject({ uuid: partido.uuid, deleted: true, schema_version: 2, payload: {} });
      expect(cuerpo.updated_at_client > partido.updated_at_client).toBe(true);
      expect(cuerpo.updated_at_client).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(0);
    });
  });

  describe('sesión (sección 6)', () => {
    it('la sync empieza con auth-refresh y guarda el token nuevo', async () => {
      authRefresh.mockResolvedValue({ token: 'tok-2', userId: 'usr1' });
      let tokenUsado = '';
      listar.mockImplementation(async (_url: string, token: string, _coleccion: string) => {
        tokenUsado = token;
        return [];
      });

      await sync.sincronizar();

      expect(sync.error()).toBeNull();
      expect(authRefresh).toHaveBeenCalledTimes(1);
      expect(authRefresh.mock.calls[0]).toEqual(['http://pb.local', '']);
      expect(tokenUsado).toBe('tok-2');
    });

    it('auth-refresh rechazado corta la sync sin tocar registros, cursores ni la cola', async () => {
      authRefresh.mockRejectedValue(new PocketBaseError('x', 401));
      base.db.exec(
        "INSERT INTO cancha (uuid, nombre, creado_en, actualizado_en, sync_base) VALUES ('c-1', 'El Potrero', '2026-01-01', '2026-01-01', '2026-01-01');" +
          "INSERT INTO camiseta (uuid, nombre, creado_en, actualizado_en, sync_base) VALUES ('k-1', 'Titular', '2026-01-01', '2026-01-01', '2026-01-01');",
      );
      await partidos.crear({
        canchaId: 1,
        camisetaId: 1,
        fechaHora: '2026-10-20T20:00',
        goles: 1,
        asistencias: 0,
        resultado: 1,
        tipoPartido: 1,
        rivalNombre: 'Los Pibes',
        estado: 'finalizado',
      });
      base.db.exec(
        "INSERT INTO settings (clave, valor) VALUES ('sync_cursor', '2026-01-01 00:00:00.000Z');" +
          "INSERT INTO settings (clave, valor) VALUES ('sync_cursor_id', 'abc');",
      );

      await sync.sincronizar();

      expect(sync.error()).toContain('Sesión vencida');
      expect(listar).not.toHaveBeenCalled();
      expect(crear).not.toHaveBeenCalled();
      expect(actualizar).not.toHaveBeenCalled();
      expect(valor(base, "SELECT valor FROM settings WHERE clave = 'sync_cursor';")).toBe(
        '2026-01-01 00:00:00.000Z',
      );
      expect(valor(base, "SELECT valor FROM settings WHERE clave = 'sync_cursor_id';")).toBe('abc');
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(1);
    });
  });

  describe('LWW y conflictos', () => {
    it('el remoto más nuevo gana, el más viejo se ignora y el eco se ignora', async () => {
      const nombre = () => valor(base, `SELECT nombre FROM camiseta WHERE uuid = '${camiseta.uuid}';`);
      const goles = () => valor(base, `SELECT goles FROM partido WHERE uuid = '${partidoMin.uuid}';`);
      remotos = { camisetas_sync: [registro(camiseta)], partidos_sync: [registro(partidoMin)] };
      await sync.sincronizar();

      const nuevo = '2026-11-24T10:00:00.000Z';
      remotos = {
        camisetas_sync: [
          registro(camiseta, { updated_at_client: nuevo, payload: { ...camiseta.payload, nombre: 'Nueva' } }),
        ],
        partidos_sync: [
          registro(partidoMin, { updated_at_client: nuevo, payload: { ...partidoMin.payload, goles: 3 } }),
        ],
      };
      await sync.sincronizar();
      expect(nombre()).toBe('Nueva');
      expect(goles()).toBe(3);

      remotos = {
        camisetas_sync: [
          registro(camiseta, {
            updated_at_client: '2026-11-20T00:00:00.000Z',
            payload: { ...camiseta.payload, nombre: 'Vieja' },
          }),
        ],
        partidos_sync: [
          registro(partidoMin, {
            updated_at_client: '2026-11-20T00:00:00.000Z',
            payload: { ...partidoMin.payload, goles: 9 },
          }),
        ],
      };
      await sync.sincronizar();
      expect(nombre()).toBe('Nueva');
      expect(goles()).toBe(3);

      remotos = {
        camisetas_sync: [
          registro(camiseta, { updated_at_client: nuevo, payload: { ...camiseta.payload, nombre: 'Eco' } }),
        ],
      };
      await sync.sincronizar();
      expect(nombre()).toBe('Nueva');
      expect(valor(base, `SELECT sync_base FROM camiseta WHERE uuid = '${camiseta.uuid}';`)).toBe(nuevo);

      expect(crear).not.toHaveBeenCalled();
      expect(actualizar).not.toHaveBeenCalled();
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(0);
    });

    it('con un pendiente local y un remoto distinto de sync_base registra un conflicto', async () => {
      remotos = { camisetas_sync: [registro(camiseta)], partidos_sync: [registro(partidoMin)] };
      await sync.sincronizar();
      await TestBed.inject(CamisetaRepository).actualizar(idDe('camiseta', camiseta.uuid), { marca: 'Local' });
      await partidos.actualizar(idDe('partido', partidoMin.uuid), { goles: 5 });

      const otro = '2026-11-24T12:00:00.000Z';
      const remotoCamiseta = registro(camiseta, {
        updated_at_client: otro,
        payload: { ...camiseta.payload, marca: 'Remota' },
      });
      remotos = {
        camisetas_sync: [remotoCamiseta],
        partidos_sync: [registro(partidoMin, { updated_at_client: otro, payload: { ...partidoMin.payload, goles: 7 } })],
      };
      await sync.sincronizar();

      expect(
        base.db.exec('SELECT entidad, uuid FROM sync_conflictos ORDER BY entidad;')[0].values,
      ).toEqual([
        ['camiseta', camiseta.uuid],
        ['partido', partidoMin.uuid],
      ]);
      // La fila local no se toca y no se sube nada en conflicto.
      expect(valor(base, `SELECT marca FROM camiseta WHERE uuid = '${camiseta.uuid}';`)).toBe('Local');
      expect(valor(base, `SELECT goles FROM partido WHERE uuid = '${partidoMin.uuid}';`)).toBe(5);
      expect(contar(base, "SELECT COUNT(*) FROM sync_dirty WHERE estado = 'conflicto';")).toBe(1);
      expect(crear).not.toHaveBeenCalled();
      expect(actualizar).not.toHaveBeenCalled();
      expect(sync.conflictos()).toBe(2);
      expect((await sync.listarConflictos()).map((c) => c.entidad).sort()).toEqual(['camiseta', 'partido']);

      // Gana lo remoto: se aplica y deja de estar pendiente.
      await sync.resolverConflicto(camiseta.uuid, 'remoto');
      expect(valor(base, `SELECT marca FROM camiseta WHERE uuid = '${camiseta.uuid}';`)).toBe('Remota');
      expect(valor(base, `SELECT sync_base = actualizado_en FROM camiseta WHERE uuid = '${camiseta.uuid}';`)).toBe(1);

      // Gana lo local: la base pasa a ser el remoto y el partido vuelve a la cola.
      await sync.resolverConflicto(partidoMin.uuid, 'local');
      expect(valor(base, `SELECT sync_base FROM partido WHERE uuid = '${partidoMin.uuid}';`)).toBe(otro);
      expect(contar(base, "SELECT COUNT(*) FROM sync_dirty WHERE estado = 'pendiente';")).toBe(1);
      expect(contar(base, 'SELECT COUNT(*) FROM sync_conflictos;')).toBe(0);
    });

    it('al subir, un remoto que cambió desde sync_base es conflicto y no se pisa', async () => {
      remotos = { camisetas_sync: [registro(camiseta)] };
      await sync.sincronizar();
      await TestBed.inject(CamisetaRepository).actualizar(idDe('camiseta', camiseta.uuid), { marca: 'Local' });
      buscar.mockResolvedValue(registro(camiseta, { updated_at_client: '2026-11-24T12:00:00.000Z' }));

      await sync.sincronizar();

      expect(actualizar).not.toHaveBeenCalled();
      expect(crear).not.toHaveBeenCalled();
      expect(contar(base, 'SELECT COUNT(*) FROM sync_conflictos;')).toBe(1);
    });

    it('un cambio local de camiseta se sube con PATCH partiendo del payload preservado', async () => {
      remotos = { camisetas_sync: [registro(camiseta)] };
      await sync.sincronizar();
      await TestBed.inject(CamisetaRepository).actualizar(idDe('camiseta', camiseta.uuid), { marca: 'Nike' });
      buscar.mockResolvedValue(registro(camiseta));

      await sync.sincronizar();

      expect(actualizar).toHaveBeenCalledTimes(1);
      const cuerpo = actualizar.mock.calls[0][4] as CuerpoPB;
      expect(cuerpo.payload).toEqual({ ...camiseta.payload, marca: 'Nike' });
      expect(valor(base, `SELECT sync_base = actualizado_en FROM camiseta WHERE uuid = '${camiseta.uuid}';`)).toBe(1);
    });
  });

  describe('cola de partidos', () => {
    beforeEach(() => {
      // Cancha y camiseta ya acordadas con el servidor: no se suben en estos tests.
      base.db.exec(
        "INSERT INTO cancha (uuid, nombre, creado_en, actualizado_en, sync_base) VALUES ('c-1', 'El Potrero', '2026-01-01', '2026-01-01', '2026-01-01');" +
          "INSERT INTO camiseta (uuid, nombre, creado_en, actualizado_en, sync_base) VALUES ('k-1', 'Titular', '2026-01-01', '2026-01-01', '2026-01-01');",
      );
    });

    function crearPartido(rival: string, estado: 'borrador' | 'finalizado' = 'finalizado') {
      return partidos.crear({
        canchaId: 1,
        camisetaId: 1,
        fechaHora: '2026-10-20T20:00',
        goles: 1,
        asistencias: 0,
        resultado: 1,
        tipoPartido: 1,
        rivalNombre: rival,
        estado,
      });
    }

    it('sube, se edita y vuelve a subir el mismo partido sin chocar con el índice único', async () => {
      const creado = await crearPartido('Los Pibes');

      await sync.sincronizar();
      expect(sync.error()).toBeNull();

      await partidos.actualizar(creado.id, { goles: 3 });
      await sync.sincronizar();

      expect(sync.error()).toBeNull();
      expect(subidos('partidos_sync')).toHaveLength(2);
      expect(subidos('partidos_sync')[1].payload).toMatchObject({ goles: 3, cancha_uuid: 'c-1', camiseta_uuid: 'k-1' });
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(0);
      expect(sync.pendientes()).toBe(0);
    });

    it('un borrador no se sube; se encola al pasar a finalizado', async () => {
      const borrador = await crearPartido('Borrador', 'borrador');
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(0);
      await sync.sincronizar();
      expect(subidos('partidos_sync')).toHaveLength(0);

      await partidos.actualizar(borrador.id, { estado: 'finalizado' });
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(1);
      await sync.sincronizar();
      expect(subidos('partidos_sync')).toHaveLength(1);
    });

    it('un partido que falla no corta la cola ni la descarga', async () => {
      await crearPartido('Falla');
      await crearPartido('Sube');
      crear.mockImplementation(async (_u: string, _t: string, _c: string, cuerpo: CuerpoPB) => {
        if (cuerpo.payload['rival_nombre'] === 'Falla') {
          throw new Error('500');
        }
        return registro(cuerpo);
      });

      await sync.sincronizar();

      expect(sync.error()).toBe('1 cambio no se pudo subir; se reintentará.');
      expect(crear).toHaveBeenCalledTimes(2);
      expect(listar).toHaveBeenCalled();
      expect(contar(base, "SELECT COUNT(*) FROM sync_dirty WHERE estado = 'error';")).toBe(1);
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(1);
    });

    it('una fila que vuelve a fallar reemplaza la fila de error anterior', async () => {
      const creado = await crearPartido('Falla');
      crear.mockRejectedValue(new Error('500'));
      await sync.sincronizar();

      // Edición nueva: fila 'pendiente' junto a la 'error' (aún en espera) del mismo
      // uuid/operación. Al fallar, pasar a 'error' chocaba con el índice único.
      await partidos.actualizar(creado.id, { goles: 2 });
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(2);
      await sync.sincronizar();

      expect(sync.error()).toContain('no se pudo subir');
      expect(contar(base, 'SELECT COUNT(*) FROM sync_dirty;')).toBe(1);
    });

    it('baja antes de subir y en el orden cancha, camiseta, botín, partido', async () => {
      await crearPartido('Orden');
      const eventos: string[] = [];
      listar.mockImplementation(async (_u: string, _t: string, coleccion: string) => {
        eventos.push(`GET ${coleccion}`);
        return [];
      });
      crear.mockImplementation(async (_u: string, _t: string, coleccion: string, cuerpo: CuerpoPB) => {
        eventos.push(`POST ${coleccion}`);
        return registro(cuerpo);
      });

      await sync.sincronizar();

      expect(eventos).toEqual([
        'GET canchas_sync',
        'GET camisetas_sync',
        'GET botines_sync',
        'GET partidos_sync',
        'POST partidos_sync',
      ]);
    });

    it('guarda el cursor y el último id de cada página descargada', async () => {
      remotos = {
        partidos_sync: [
          { id: 'r1', uuid: '', updated: '2026-11-01 10:00:00.000Z' },
          { id: 'r2', uuid: '', updated: '2026-11-01 10:00:00.000Z' },
        ] as never,
      };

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
