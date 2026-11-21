import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DiagnosticsService } from '../diagnostics/diagnostics.service';
import { DatabaseService, MENSAJE_BASE_DATOS_CERRADA } from './database.service';
import { INDICES_ESQUEMA, MARCAR_VERSION_4, MIGRACION_4_FTS, PRAGMAS } from './schema';

const h = vi.hoisted(() => {
  const control = {
    nativo: true,
    plataforma: 'android',
    modo: 'ok' as 'ok' | 'error' | 'colgado',
    falloFts: false,
    tablasExistentes: false,
    /** Android/SQLCipher: execute() rechaza sentencias que devuelven filas. */
    executeRechazaPragmas: false,
    conexionesCreadas: 0,
    ejecutadas: [] as { sql: string; transaccion?: boolean }[],
    /** Sentencias pasadas a executeSet() (no se parten: sirve para triggers). */
    sets: [] as string[],
    runs: [] as { sql: string; valores?: unknown[]; enTx?: boolean }[],
    consultas: [] as { sql: string; valores?: unknown[] }[],
    cierres: 0,
    /** Filas que informa run() como cambiadas. */
    cambiosRun: 1,
    /** Hay un BEGIN sin COMMIT/ROLLBACK en la conexión simulada. */
    enTx: false,
    /** Tabla settings simulada (persiste entre aperturas de un mismo test). */
    ajustes: {} as Record<string, string>,
    setsTransaccion: [] as (boolean | undefined)[],
  };

  class MockConexion {
    async open(): Promise<void> {
      if (control.modo === 'colgado') {
        await new Promise<void>(() => undefined);
      }
      if (control.modo === 'error') {
        throw new Error('disk I/O error');
      }
    }

    async close(): Promise<void> {
      control.cierres += 1;
    }

    async execute(sql: string, transaccion = true): Promise<void> {
      if (control.falloFts && sql.includes('CREATE VIRTUAL TABLE')) {
        throw new Error('no such module: fts5');
      }
      if (control.executeRechazaPragmas && sql.trim().startsWith('PRAGMA')) {
        throw new Error(
          'Queries can be performed using SQLiteDatabase query or rawQuery methods only.',
        );
      }
      control.ejecutadas.push({ sql, transaccion });
    }

    async executeSet(
      set: { statement: string; values: unknown[] }[],
      transaccion = true,
    ): Promise<{ changes: { changes: number; lastId: number } }> {
      control.setsTransaccion.push(transaccion);
      for (const item of set) {
        if (control.falloFts && item.statement.includes('CREATE VIRTUAL TABLE')) {
          throw new Error('no such module: fts5');
        }
        control.sets.push(item.statement);
      }
      return { changes: { changes: set.length, lastId: 1 } };
    }

    async run(
      sql: string,
      valores: unknown[] = [],
      _transaccion = true,
    ): Promise<{ changes: { changes: number; lastId: number } }> {
      control.runs.push({ sql, valores, enTx: control.enTx });
      if (sql.includes('INSERT INTO settings')) {
        control.ajustes[String(valores[0])] = String(valores[1]);
      }
      return { changes: { changes: control.cambiosRun, lastId: 7 } };
    }

    async query(sql: string, valores: unknown[] = []): Promise<{ values: unknown[] }> {
      control.consultas.push({ sql, valores });
      if (sql.includes('FROM settings')) {
        const valor = control.ajustes[String(valores[0])];
        return { values: valor === undefined ? [] : [{ valor }] };
      }
      if (sql.includes('PRAGMA user_version')) {
        return { values: [{ user_version: 0 }] };
      }
      if (sql.includes('sqlite_master')) {
        if (control.tablasExistentes) {
          return { values: [{ name: valores[0] }] };
        }
        return { values: [] };
      }
      return { values: [] };
    }

    async beginTransaction(): Promise<void> {
      control.enTx = true;
    }
    async commitTransaction(): Promise<void> {
      control.enTx = false;
    }
    async rollbackTransaction(): Promise<void> {
      control.enTx = false;
    }
  }

  class MockSQLiteConnection {
    constructor(_plugin: unknown) {}

    async createConnection(): Promise<MockConexion> {
      control.conexionesCreadas += 1;
      return new MockConexion();
    }

    async closeConnection(): Promise<void> {}

    async isSecretStored(): Promise<{ result: boolean }> {
      return { result: true };
    }

    async setEncryptionSecret(): Promise<void> {}

    async initWebStore(): Promise<void> {
      throw new Error('The jeep-sqlite element is not present in the DOM!');
    }

    async saveToStore(): Promise<void> {}
  }

  return { control, MockSQLiteConnection };
});

vi.mock('@capacitor-community/sqlite', () => ({
  SQLiteConnection: h.MockSQLiteConnection,
  CapacitorSQLite: {},
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => h.control.nativo,
    getPlatform: () => h.control.plataforma,
  },
}));

vi.mock('jeep-sqlite/loader', () => ({
  defineCustomElements: () => undefined,
}));

const control = h.control;

function reiniciarControl(): void {
  control.nativo = true;
  control.plataforma = 'android';
  control.modo = 'ok';
  control.falloFts = false;
  control.tablasExistentes = false;
  control.executeRechazaPragmas = false;
  control.conexionesCreadas = 0;
  control.ejecutadas = [];
  control.sets = [];
  control.runs = [];
  control.consultas = [];
  control.cierres = 0;
  control.cambiosRun = 1;
  control.enTx = false;
  control.ajustes = {};
  control.setsTransaccion = [];
}

describe('DatabaseService', () => {
  let db: DatabaseService;
  let diagnostics: DiagnosticsService;

  beforeEach(() => {
    reiniciarControl();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    db = TestBed.inject(DatabaseService);
    diagnostics = TestBed.inject(DiagnosticsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('abre la base, aplica PRAGMAs, migra V1->V3, crea índices y habilita FTS', async () => {
    const marcar = vi.spyOn(diagnostics, 'marcar');

    await db.inicializar();

    expect(db.estado()).toBe('abierta');
    expect(db.error()).toBeNull();
    expect(db.busquedaFtsDisponible()).toBe(true);
    expect(control.conexionesCreadas).toBe(1);

    // Los PRAGMAs van por query() para tolerar Android/SQLCipher (execute()
    // rechaza sentencias con filas, p. ej. PRAGMA journal_mode).
    const pragmas = control.consultas
      .map((item) => item.sql)
      .filter((sql) => sql.startsWith('PRAGMA') && !sql.includes('user_version'));
    for (const pragma of PRAGMAS) {
      expect(pragmas).toContain(pragma);
    }
    expect(pragmas.indexOf(PRAGMAS[0])).toBeLessThan(pragmas.indexOf(PRAGMAS[2]));
    expect(PRAGMAS[0]).toBe('PRAGMA page_size = 4096;');
    expect(PRAGMAS[1]).toBe('PRAGMA auto_vacuum = INCREMENTAL;');

    const migracionV1 = control.ejecutadas.find(
      (item) =>
        item.transaccion === true &&
        item.sql.includes('CREATE TABLE perfil') &&
        item.sql.includes('PRAGMA user_version = 1'),
    );
    expect(migracionV1).toBeDefined();
    const migracionV2 = control.ejecutadas.find(
      (item) => item.transaccion === true && item.sql.includes('CREATE TABLE sync_conflictos'),
    );
    expect(migracionV2).toBeDefined();
    const migracionV3 = control.ejecutadas.find(
      (item) => item.transaccion === true && item.sql.includes('CREATE TABLE presupuesto'),
    );
    expect(migracionV3).toBeDefined();

    for (const indice of INDICES_ESQUEMA) {
      expect(control.ejecutadas.some((item) => item.sql === indice)).toBe(true);
    }

    // FTS va por executeSet(): el plugin rompería el trigger AFTER UPDATE.
    expect(control.sets.some((sql) => sql.includes('CREATE VIRTUAL TABLE partido_fts'))).toBe(
      true,
    );
    expect(control.sets.some((sql) => sql.includes('partido_fts_au'))).toBe(true);
    expect(
      control.ejecutadas.some((item) => item.sql.includes('VALUES(\'rebuild\')')),
    ).toBe(true);

    expect(marcar).toHaveBeenCalledWith('db-open');
    expect(marcar).not.toHaveBeenCalledWith('db-error');
  });

  it('memoiza la inicialización y no abre dos veces', async () => {
    const primera = db.inicializar();
    const segunda = db.inicializar();

    expect(segunda).toBe(primera);

    await Promise.all([primera, segunda]);

    expect(control.conexionesCreadas).toBe(1);
    expect(db.estado()).toBe('abierta');
  });

  it('nunca rechaza si la apertura falla y deja la causa real en error()', async () => {
    control.modo = 'error';
    const marcar = vi.spyOn(diagnostics, 'marcar');

    await expect(db.inicializar()).resolves.toBeUndefined();

    expect(db.estado()).toBe('error');
    expect(db.error()).toContain('disk I/O error');
    expect(console.error).toHaveBeenCalled();
    expect(marcar).toHaveBeenCalledWith('db-error');
  });

  it('consulta, ejecuta y transacciona con un error claro si la base no está abierta', async () => {
    control.modo = 'error';
    await db.inicializar();

    await expect(db.consultar('SELECT 1;')).rejects.toThrow(MENSAJE_BASE_DATOS_CERRADA);
    await expect(db.ejecutar('UPDATE partido SET goles = 0;')).rejects.toThrow(
      MENSAJE_BASE_DATOS_CERRADA,
    );
    await expect(db.transaccion(async () => 1)).rejects.toThrow(MENSAJE_BASE_DATOS_CERRADA);
    expect(db.estado()).toBe('error');
  });

  it('corta la apertura a los 12 s y pasa a estado error sin colgarse', async () => {
    vi.useFakeTimers();
    control.modo = 'colgado';

    const apertura = db.inicializar();
    await vi.advanceTimersByTimeAsync(12_001);
    await expect(apertura).resolves.toBeUndefined();

    expect(db.estado()).toBe('error');
    expect(db.error()).toContain('12 s');
  });

  it('reintentar() vuelve a abrir la base después de un error', async () => {
    control.modo = 'error';
    await db.inicializar();
    expect(db.estado()).toBe('error');

    control.modo = 'ok';
    await db.reintentar();

    expect(db.estado()).toBe('abierta');
    expect(db.error()).toBeNull();
    expect(control.conexionesCreadas).toBe(2);
  });

  it('recupera una base a medio migrar sin volver a ejecutar CREATE TABLE', async () => {
    control.tablasExistentes = true;

    await db.inicializar();

    expect(db.estado()).toBe('abierta');
    expect(control.ejecutadas.some((item) => item.sql.includes('CREATE TABLE perfil'))).toBe(false);
    expect(
      control.ejecutadas.some((item) => item.sql === 'PRAGMA user_version = 1;'),
    ).toBe(true);
  });

  it('sigue abriendo aunque FTS5 no exista en el build de SQLite', async () => {
    control.falloFts = true;

    await db.inicializar();

    expect(db.estado()).toBe('abierta');
    expect(db.busquedaFtsDisponible()).toBe(false);
    expect(
      control.runs.some(
        (item) => item.sql.includes('INSERT INTO settings') && item.valores?.[1] === '0',
      ),
    ).toBe(true);
  });

  it('abre la base en Android aunque execute() rechace los PRAGMA con filas', async () => {
    // Reproduce el fallo real en dispositivo: SQLCipher responde
    // "Queries can be performed using SQLiteDatabase query or rawQuery methods only"
    // a execute("PRAGMA journal_mode = WAL;") y antes eso dejaba la app en blanco.
    control.executeRechazaPragmas = true;

    await db.inicializar();

    expect(db.estado()).toBe('abierta');
    expect(db.error()).toBeNull();
    expect(
      control.ejecutadas.some((item) => item.sql.includes('CREATE TABLE perfil')),
    ).toBe(true);
    expect(
      control.ejecutadas.some((item) => item.sql.includes('CREATE TABLE presupuesto')),
    ).toBe(true);
  });

  it('pragma() ejecuta sentencias con y sin filas sin romper', async () => {
    await db.inicializar();

    await expect(db.pragma('PRAGMA optimize;')).resolves.toEqual([]);
    expect(control.consultas.some((item) => item.sql === 'PRAGMA optimize;')).toBe(true);
  });

  it('marca no-disponible cuando falta jeep-sqlite en web', async () => {
    control.nativo = false;
    control.plataforma = 'web';

    await expect(db.inicializar()).resolves.toBeUndefined();

    expect(db.estado()).toBe('no-disponible');
    expect(db.error()).toContain('jeep-sqlite');
  });

  it('una escritura concurrente hecha fuera de la transacción espera la cola y sobrevive al rollback', async () => {
    await db.inicializar();
    let liberar!: () => void;
    const bloqueo = new Promise<void>((resolver) => (liberar = resolver));

    const transaccion = db.transaccion(async () => {
      await db.ejecutar("UPDATE partido SET goles = 1 WHERE id = 1;");
      // Anidada: se suma a la transacción en curso sin deadlock.
      await db.transaccion(() => db.ejecutar("UPDATE partido SET goles = 2 WHERE id = 1;"));
      await bloqueo;
      throw new Error('falla adentro');
    });
    const externa = db.ejecutar("UPDATE camiseta SET nombre = 'externa' WHERE id = 1;");

    liberar();
    await expect(transaccion).rejects.toThrow('falla adentro');
    await externa;

    const internas = control.runs.filter((item) => item.sql.includes('partido SET goles'));
    expect(internas).toHaveLength(2);
    expect(internas.every((item) => item.enTx)).toBe(true);
    const fila = control.runs.find((item) => item.sql.includes("'externa'"));
    expect(fila?.enTx).toBe(false);
    expect(control.runs.indexOf(fila!)).toBeGreaterThan(control.runs.indexOf(internas[1]));
  });

  it('transaccionAislada: una escritura ajena hecha DURANTE la transacción espera y sobrevive al rollback', async () => {
    await db.inicializar();
    let liberar!: () => void;
    const bloqueo = new Promise<void>((resolver) => (liberar = resolver));
    // Un "repositorio" que guarda la base inyectada, con otro adentro.
    const interno = { db, guardar: function (this: { db: DatabaseService }) {
      return this.db.ejecutar('UPDATE partido SET goles = 3 WHERE id = 1;');
    } };
    // `nivel` no guarda la base: solo llega a ella a través de `interno`.
    const repo = { nivel: { interno } };
    let externa: Promise<unknown> | undefined;

    const transaccion = db.transaccionAislada(async (con) => {
      const tx = con(db);
      await tx.ejecutar('UPDATE partido SET goles = 1 WHERE id = 1;');
      // Anidada desde el ejecutor: se suma sin deadlock.
      await tx.transaccion(() => tx.ejecutar('UPDATE partido SET goles = 2 WHERE id = 1;'));
      await con(repo).nivel.interno.guardar();
      // Llega con la transacción ya abierta: antes se sumaba a ella.
      externa = db.ejecutar("UPDATE camiseta SET nombre = 'externa' WHERE id = 1;");
      await bloqueo;
      throw new Error('falla adentro');
    });

    await Promise.resolve();
    liberar();
    await expect(transaccion).rejects.toThrow('falla adentro');
    await externa;

    const internas = control.runs.filter((item) => item.sql.includes('partido SET goles'));
    expect(internas).toHaveLength(3);
    expect(internas.every((item) => item.enTx)).toBe(true);
    const fila = control.runs.find((item) => item.sql.includes("'externa'"));
    expect(fila?.enTx).toBe(false);
    // El original no quedó apuntando al ejecutor.
    expect(repo.nivel.interno.db).toBe(db);
  });

  it('cuenta escrituras sólo si la sentencia cambió filas', async () => {
    await db.inicializar();

    control.cambiosRun = 0;
    await db.ejecutar('UPDATE partido SET goles = 0 WHERE id = -1;');
    expect(db.escrituras()).toBe(0);

    control.cambiosRun = 1;
    await db.ejecutar('UPDATE partido SET goles = 0 WHERE id = 1;');
    expect(db.escrituras()).toBe(1);
  });

  it('ejecutarLote() usa executeSet sin transacción propia e ignora sets vacíos', async () => {
    await db.inicializar();
    control.setsTransaccion = [];

    await expect(db.ejecutarLote([])).resolves.toEqual({ cambios: 0, ultimoId: null });
    const resultado = await db.ejecutarLote([
      { statement: 'INSERT INTO settings (clave, valor) VALUES (?, ?);', values: ['a', '1'] },
      { statement: 'INSERT INTO settings (clave, valor) VALUES (?, ?);', values: ['b', '2'] },
    ]);

    expect(resultado.cambios).toBe(2);
    expect(control.setsTransaccion).toEqual([false]);
    expect(db.escrituras()).toBe(1);
  });

  it('crea los índices complementarios una sola vez y migra a V4 en un executeSet', async () => {
    await db.inicializar();
    expect(control.ajustes['indices_esquema']).toBe('1');
    expect(control.sets).toContain(MARCAR_VERSION_4);
    expect(control.sets).toContain("DELETE FROM sync_dirty WHERE estado = 'hecho';");
    // Base nueva: todavía no hay tabla FTS, así que V4 no toca el trigger.
    expect(control.sets).not.toContain(MIGRACION_4_FTS[0]);

    await db.cerrar();
    control.ejecutadas = [];
    await db.inicializar();

    expect(db.estado()).toBe('abierta');
    for (const indice of INDICES_ESQUEMA) {
      expect(control.ejecutadas.some((item) => item.sql === indice)).toBe(false);
    }
  });

  it('V4 reemplaza el trigger FTS de update si la tabla FTS ya existe', async () => {
    control.tablasExistentes = true;

    await db.inicializar();

    expect(control.sets).toContain('DROP TRIGGER IF EXISTS partido_fts_au;');
    const trigger = control.sets.find((sql) => sql.startsWith('CREATE TRIGGER partido_fts_au'));
    expect(trigger).toContain('AFTER UPDATE OF rival_nombre, comentario_personal, tags');
  });
});
