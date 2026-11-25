import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import {
  CapacitorSQLite,
  SQLiteConnection,
  SQLiteDBConnection,
  type capSQLiteSet,
} from '@capacitor-community/sqlite';

import { DiagnosticsService } from '../diagnostics/diagnostics.service';
import {
  BUSQUEDA_FTS_SENTENCIAS,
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
  REBUILD_BUSQUEDA_FTS,
  TABLAS_MIGRACION_1,
  TABLAS_MIGRACION_2,
  TABLAS_MIGRACION_3,
  VERSION_ESQUEMA_1,
  VERSION_ESQUEMA_2,
  VERSION_ESQUEMA_3,
  VERSION_ESQUEMA_4,
  VERSION_ESQUEMA_5,
} from './schema';

export type EstadoBaseDatos = 'cerrada' | 'abriendo' | 'abierta' | 'no-disponible' | 'error';

export interface ResultadoEjecucion {
  cambios: number;
  ultimoId: number | null;
}

const NOMBRE_BASE_DATOS = 'mifutbolmobile';
const CLAVE_FTS = 'fts_disponible';
/** Versión de INDICES_ESQUEMA ya aplicada; subirla si se agrega un índice. */
const CLAVE_INDICES = 'indices_esquema';
const VERSION_INDICES = '1';

/**
 * Tiempo máximo que `inicializar()` espera a que el plugin abra la base.
 * Debe ser menor que el límite del overlay de arranque de index.html (20 s)
 * para que el usuario vea el aviso de error antes de que la pantalla se rinda.
 */
const TIEMPO_LIMITE_APERTURA_MS = 12_000;

/** Tope para tareas de limpieza (close/vacuum) que no deben colgar un reintento. */
const TIEMPO_LIMITE_LIMPIEZA_MS = 3_000;

export const MENSAJE_BASE_DATOS_CERRADA = 'La base de datos no está abierta.';

interface FilaVersion {
  user_version: number;
}

interface FilaTabla {
  name: string;
}

/**
 * Única puerta de entrada a SQLite.
 *
 * Contrato de arranque (lo consumen app.component y los guards):
 * - `inicializar()` está memoizada por intento, NUNCA rechaza y NUNCA queda
 *   colgada: si el plugin no responde en ~12 s pasa a estado 'error'.
 * - `reintentar()` invalida el intento actual, limpia la conexión y vuelve a
 *   abrir (es lo que usa el botón "Reintentar" del aviso de la DB).
 * - `consultar()`/`ejecutar()` lanzan el mensaje de MENSAJE_BASE_DATOS_CERRADA
 *   si la base no abrió, en lugar de quedarse esperando para siempre.
 */
@Injectable({ providedIn: 'root' })
export class DatabaseService {
  private readonly sqlite = new SQLiteConnection(CapacitorSQLite);
  private readonly diagnostics = inject(DiagnosticsService);

  private conexion: SQLiteDBConnection | null = null;
  private inicializacion: Promise<void> | null = null;
  /** Generación del intento de apertura; sirve para descartar aperturas viejas. */
  private intento = 0;
  private enTransaccion = false;
  /**
   * Cola de exclusión: cada transacción y cada operación suelta hecha fuera de
   * una transacción se encadena acá, así una escritura externa no se mete en
   * medio de un BEGIN...COMMIT ajeno ni se deshace con su rollback.
   */
  private cola: Promise<unknown> = Promise.resolve();

  readonly estado = signal<EstadoBaseDatos>('cerrada');
  readonly escrituras = signal(0);
  readonly error = signal<string | null>(null);

  private readonly ftsDisponible = signal(false);
  /**
   * Indica si la búsqueda FTS5 está operativa (sólo nativo). Los repositorios
   * lo usan para elegir entre `MATCH` y el fallback con `LIKE`.
   */
  readonly busquedaFtsDisponible = this.ftsDisponible.asReadonly();

  inicializar(): Promise<void> {
    if (this.estado() === 'abierta' && this.conexion) {
      return Promise.resolve();
    }
    this.inicializacion ??= this.abrirConLimite();
    return this.inicializacion;
  }

  /**
   * Reintenta abrir la base desde cero. Pensada para el aviso de error de
   * arranque; nunca rechaza y nunca cuelga (la apertura en sí tiene timeout).
   */
  async reintentar(): Promise<void> {
    if (this.estado() === 'abierta' && this.conexion) {
      return;
    }

    this.diagnostics.marcar('db-retry');
    this.intento += 1;
    this.inicializacion = null;
    this.enTransaccion = false;
    // Una operación colgada del intento anterior no debe bloquear el nuevo.
    this.cola = Promise.resolve();
    this.ftsDisponible.set(false);
    this.error.set(null);
    this.estado.set('cerrada');

    await this.esperarConLimite(
      this.liberarConexion(),
      TIEMPO_LIMITE_LIMPIEZA_MS,
      'No se pudo limpiar la conexión anterior antes de reintentar.',
    );

    await this.inicializar();
  }

  async ejecutar(sql: string, valores: unknown[] = []): Promise<ResultadoEjecucion> {
    await this.inicializar();
    return this.enCola(async () => {
      const resultado = await this.conexionAbierta().run(sql, valores, false);
      return this.registrarEscritura(resultado.changes);
    });
  }

  /**
   * Varias sentencias en una sola llamada al plugin (executeSet sin transacción
   * propia: dentro de `transaccion()` se suma a la abierta). Cada entrada lleva
   * los valores de UNA fila; no usar el formato multi-fila del plugin (en
   * Android arma el SQL concatenando texto).
   */
  async ejecutarLote(set: capSQLiteSet[]): Promise<ResultadoEjecucion> {
    if (set.length === 0) {
      // jeep-sqlite rechaza un set vacío.
      return { cambios: 0, ultimoId: null };
    }
    await this.inicializar();
    return this.enCola(async () => {
      const resultado = await this.conexionAbierta().executeSet(set, false);
      return this.registrarEscritura(resultado.changes);
    });
  }

  async consultar<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
    await this.inicializar();
    return this.enCola(async () => {
      const resultado = await this.conexionAbierta().query(sql, valores);
      return (resultado.values ?? []) as T[];
    });
  }

  async transaccion<T>(trabajo: () => Promise<T>): Promise<T> {
    await this.inicializar();

    // Anidar transacciones en SQLite no es posible: si ya hay una abierta el
    // trabajo se suma a ella (antes esto rompía con "cannot start a transaction
    // within a transaction").
    if (this.enTransaccion) {
      return trabajo();
    }

    return this.enCola(() => this.correrTransaccion(this, trabajo));
  }

  /**
   * Transacción aislada para operaciones largas (importar, restaurar, purgar).
   * El trabajo debe tocar la base SOLO a través de `con(...)`: `con(this.db)`
   * da un ejecutor propio de la transacción y `con(servicio)` una copia del
   * servicio (y de los servicios que tenga adentro) que usa ese ejecutor. Como
   * la base compartida no queda marcada "en transacción", cualquier llamada
   * ajena espera la cola y no se deshace con un rollback de esta operación.
   * Una llamada a la base compartida hecha desde el trabajo se quedaría
   * esperando la propia transacción: por eso todo pasa por `con`.
   */
  async transaccionAislada<T>(
    trabajo: (con: <S extends object>(servicio: S) => S) => Promise<T>,
  ): Promise<T> {
    await this.inicializar();

    if (this.enTransaccion) {
      // Ya dentro de una transacción (este es el ejecutor de una aislada, o
      // hay una común abierta): se suma a ella como `transaccion()`.
      return trabajo((servicio) => servicio);
    }

    const ejecutor = Object.create(this) as DatabaseService;
    ejecutor.enTransaccion = true;
    const copias = new Map<object, object>();
    const con = <S extends object>(servicio: S): S => this.enlazar(servicio, ejecutor, copias);
    return this.enCola(() => this.correrTransaccion(ejecutor, () => trabajo(con)));
  }

  /** Copia de `servicio` cuyas referencias a esta base (directas o vía otros servicios) apuntan a `ejecutor`. */
  private enlazar<S extends object>(
    servicio: S,
    ejecutor: DatabaseService,
    copias: Map<object, object>,
  ): S {
    if ((servicio as object) === this) {
      return ejecutor as unknown as S;
    }
    return (this.copiaSiUsaBase(servicio, ejecutor, copias, new Set()) ?? servicio) as S;
  }

  /** null si ni el objeto ni nada colgado de él (a cualquier profundidad) usa esta base. */
  private copiaSiUsaBase(
    objeto: object,
    ejecutor: DatabaseService,
    copias: Map<object, object>,
    enCurso: Set<object>,
  ): object | null {
    const previa = copias.get(objeto);
    if (previa || enCurso.has(objeto)) {
      return previa ?? null;
    }
    enCurso.add(objeto);
    let copia: Record<string, unknown> | null = null;
    for (const [clave, valor] of Object.entries(objeto)) {
      const reemplazo =
        valor === this
          ? ejecutor
          : valor !== null && typeof valor === 'object' && !Array.isArray(valor)
            ? this.copiaSiUsaBase(valor, ejecutor, copias, enCurso)
            : null;
      if (reemplazo) {
        copia ??= Object.create(objeto) as Record<string, unknown>;
        copia[clave] = reemplazo;
      }
    }
    if (copia) {
      copias.set(objeto, copia);
    }
    return copia;
  }

  private async correrTransaccion<T>(
    ejecutor: DatabaseService,
    trabajo: () => Promise<T>,
  ): Promise<T> {
    const conexion = this.conexionAbierta();
    await conexion.beginTransaction();
    ejecutor.enTransaccion = true;
    let resultado: T;
    try {
      resultado = await trabajo();
      await conexion.commitTransaction();
    } catch (error) {
      try {
        await conexion.rollbackTransaction();
      } catch (errorRollback) {
        console.error(
          '[DatabaseService] Falló el rollback de la transacción; se propaga el error original.',
          errorRollback,
        );
      }
      throw error;
    } finally {
      ejecutor.enTransaccion = false;
    }

    await this.persistirWeb();
    return resultado;
  }

  /**
   * Fuera de una transacción la operación espera su turno en la cola. Con una
   * transacción activa corre directo: el trabajo de la transacción llama a
   * ejecutar/consultar/transaccion de este mismo servicio y, si esperara la
   * cola, se esperaría a sí mismo (deadlock).
   * shortcut: JS no tiene contexto async, así que en una `transaccion()` común
   * una llamada AJENA hecha mientras está abierta se suma a ella (y a su
   * rollback). Las operaciones largas usan `transaccionAislada()`, que no tiene
   * ese problema; pasar a ella cualquier otra transacción que tarde.
   */
  private enCola<T>(operacion: () => Promise<T>): Promise<T> {
    if (this.enTransaccion) {
      return operacion();
    }
    const turno = this.cola.then(operacion);
    // La cola sigue aunque la operación falle (el error le llega a quien llamó).
    this.cola = turno.catch(() => undefined);
    return turno;
  }

  private async registrarEscritura(
    cambios: { changes?: number; lastId?: number } | undefined,
  ): Promise<ResultadoEjecucion> {
    // `changes` es la diferencia de total_changes() que calcula el plugin.
    if ((cambios?.changes ?? 0) > 0) {
      this.escrituras.update((total) => total + 1);
    }
    if (!this.enTransaccion) {
      await this.persistirWeb();
    }
    return {
      cambios: cambios?.changes ?? 0,
      ultimoId: cambios?.lastId ?? null,
    };
  }

  async cerrar(): Promise<void> {
    if (!this.conexion && this.estado() === 'cerrada') {
      return;
    }

    if (this.conexion) {
      await this.ejecutarPragma(this.conexion, 'PRAGMA optimize;');
      await this.ejecutarPragma(this.conexion, 'PRAGMA incremental_vacuum;');
      await this.persistirWeb();
    }

    this.intento += 1;
    this.ftsDisponible.set(false);
    await this.esperarConLimite(
      this.liberarConexion(),
      TIEMPO_LIMITE_LIMPIEZA_MS,
      'No se pudo cerrar la conexión SQLite a tiempo.',
    );

    this.inicializacion = null;
    this.enTransaccion = false;
    this.cola = Promise.resolve();
    this.estado.set('cerrada');
  }

  /** Apertura con timeout duro: pase lo que pase, la promesa se resuelve. */
  private async abrirConLimite(): Promise<void> {
    const intento = ++this.intento;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const expirado = new Promise<true>((resolver) => {
      temporizador = setTimeout(() => resolver(true), TIEMPO_LIMITE_APERTURA_MS);
    });

    try {
      const seAgoto = await Promise.race([
        this.abrir(intento).then(() => false),
        expirado,
      ]);

      if (!seAgoto) {
        return;
      }

      const segundos = TIEMPO_LIMITE_APERTURA_MS / 1000;
      const mensaje =
        `La base de datos no respondió en ${segundos} s. Puede faltar almacenamiento ` +
        'o el plugin SQLite quedó bloqueado; probá reintentar.';
      this.registrarFallo(mensaje, intento, new Error(mensaje));
      // Invalida el intento colgado: si más tarde termina, no puede pisar el
      // estado de error ni abrir una conexión nueva por detrás.
      this.intento += 1;
      void this.liberarConexion();
    } catch (error) {
      this.registrarFallo(this.mensajeDeError(error), intento, error);
    } finally {
      clearTimeout(temporizador);
    }
  }

  private async abrir(intento: number): Promise<void> {
    this.estado.set('abriendo');
    this.error.set(null);
    this.ftsDisponible.set(false);

    try {
      const nativo = Capacitor.isNativePlatform();
      if (nativo) {
        await this.prepararClave();
      } else {
        await this.inicializarWeb();
      }

      if (intento !== this.intento) {
        return;
      }

      const conexion = await this.sqlite.createConnection(
        NOMBRE_BASE_DATOS,
        nativo,
        nativo ? 'secret' : 'no-encryption',
        0,
        false,
      );

      if (intento !== this.intento) {
        await this.esperarConLimite(
          this.descartarConexion(conexion),
          TIEMPO_LIMITE_LIMPIEZA_MS,
          'No se pudo descartar la conexión de un intento vencido.',
        );
        return;
      }

      this.conexion = conexion;

      await conexion.open();

      if (intento !== this.intento) {
        await this.esperarConLimite(
          this.liberarConexion(),
          TIEMPO_LIMITE_LIMPIEZA_MS,
          'No se pudo liberar la conexión de un intento vencido.',
        );
        return;
      }

      await this.aplicarPragmas(conexion);
      await this.migrar(conexion);
      await this.aplicarIndices(conexion);
      await this.configurarBusqueda(conexion);
      await this.persistirWeb();

      if (intento !== this.intento) {
        await this.esperarConLimite(
          this.liberarConexion(),
          TIEMPO_LIMITE_LIMPIEZA_MS,
          'No se pudo liberar la conexión de un intento vencido.',
        );
        return;
      }

      this.diagnostics.marcar('db-open');
      this.estado.set('abierta');
    } catch (error) {
      if (intento !== this.intento) {
        return;
      }
      await this.esperarConLimite(
        this.liberarConexion(),
        TIEMPO_LIMITE_LIMPIEZA_MS,
        'No se pudo liberar la conexión tras un fallo de apertura.',
      );
      this.registrarFallo(this.mensajeDeError(error), intento, error);
    }
  }

  private async inicializarWeb(): Promise<void> {
    if (typeof window === 'undefined') {
      throw new Error(
        'SQLite web no está disponible: se necesita un entorno con window (jeep-sqlite).',
      );
    }
    const { defineCustomElements } = await import('jeep-sqlite/loader');
    defineCustomElements(window);
    await this.sqlite.initWebStore();
  }

  private async prepararClave(): Promise<void> {
    let claveAlmacenada = false;
    try {
      claveAlmacenada = (await this.sqlite.isSecretStored()).result ?? false;
    } catch (error) {
      // No es fatal: si la consulta falla igual intentamos guardar la clave.
      // Ojo: si ya existe una clave y esta llamada falla, setEncryptionSecret
      // puede lanzar "Secret already stored", que sí es fatal para la apertura.
      console.error(
        '[DatabaseService] No se pudo comprobar si la clave de cifrado estaba guardada.',
        error,
      );
    }

    if (claveAlmacenada) {
      return;
    }

    try {
      await this.sqlite.setEncryptionSecret(this.generarClave());
    } catch (error) {
      console.error('[DatabaseService] No se pudo guardar la clave de cifrado.', error);
      // Carrera: la clave puede haberse guardado entre la comprobación y el set.
      try {
        if ((await this.sqlite.isSecretStored()).result) {
          return;
        }
      } catch (errorComprobacion) {
        console.error(
          '[DatabaseService] No se pudo reconfirmar la clave de cifrado.',
          errorComprobacion,
        );
      }
      throw error;
    }
  }

  private generarClave(): string {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    // 32 bytes: el spread no corre riesgo de exceder la pila.
    return btoa(String.fromCharCode(...bytes));
  }

  private async aplicarPragmas(conexion: SQLiteDBConnection): Promise<void> {
    for (const pragma of PRAGMAS) {
      await this.ejecutarPragma(conexion, pragma);
    }
  }

  /**
   * Ejecuta un PRAGMA tolerando las dos implementaciones del plugin:
   * - Android usa SQLCipher: `execute()` es execSQL y RECHAZA cualquier
   *   sentencia que devuelva filas ("Queries can be performed using
   *   SQLiteDatabase query or rawQuery methods only"). `PRAGMA journal_mode`
   *   devuelve fila, así que en nativo hay que ir por `query()`.
   * - Web (jeep-sqlite/sql.js) acepta ambos.
   * Se intenta query() y, si no aplica, execute(); así un PRAGMA desconocido
   * nunca impide abrir la base.
   */
  private async ejecutarPragma(conexion: SQLiteDBConnection, pragma: string): Promise<void> {
    try {
      await conexion.query(pragma);
      return;
    } catch (errorConsulta) {
      try {
        await conexion.execute(pragma, false);
      } catch (errorEjecucion) {
        console.error(`[DatabaseService] Falló el PRAGMA "${pragma}".`, {
          consulta: errorConsulta,
          ejecucion: errorEjecucion,
        });
      }
    }
  }

  /** PRAGMA que puede devolver filas (journal_mode, optimize, vacuum...). */
  async pragma(sql: string): Promise<unknown[]> {
    await this.inicializar();
    return this.enCola(async () => {
      const conexion = this.conexionAbierta();
      let filas: unknown[] = [];
      try {
        const resultado = await conexion.query(sql);
        filas = resultado.values ?? [];
      } catch (errorConsulta) {
        console.error(`[DatabaseService] El PRAGMA "${sql}" no devolvió filas; se ejecuta sin resultado.`, errorConsulta);
        try {
          await conexion.execute(sql, false);
        } catch (errorEjecucion) {
          console.error(`[DatabaseService] Falló el PRAGMA "${sql}".`, errorEjecucion);
        }
      }
      // optimize/incremental_vacuum pueden reescribir páginas de la base web.
      if (!this.enTransaccion) {
        await this.persistirWeb();
      }
      return filas;
    });
  }

  private async migrar(conexion: SQLiteDBConnection): Promise<void> {
    const version = await this.versionEsquema(conexion);

    if (version < VERSION_ESQUEMA_1) {
      // Recuperación: si una ejecución anterior creó las tablas pero murió antes
      // de grabar user_version, no reintentamos el CREATE TABLE (fallaría con
      // "table already exists" y dejaría la base inutilizable para siempre).
      if (await this.tablasExisten(conexion, TABLAS_MIGRACION_1)) {
        await conexion.execute(MARCAR_VERSION_1, false);
      } else {
        // Migración + user_version en la MISMA transacción: si algo falla no
        // queda un esquema a medio crear.
        await conexion.execute(`${MIGRACION_1}\n${MARCAR_VERSION_1}`, true);
        await this.vacuumInicial(conexion);
      }
    }

    if (version < VERSION_ESQUEMA_2) {
      if (!(await this.tablasExisten(conexion, TABLAS_MIGRACION_2))) {
        await conexion.execute(`${MIGRACION_2}\n${MARCAR_VERSION_2}`, true);
      } else {
        await conexion.execute(MARCAR_VERSION_2, false);
      }
    }

    if (version < VERSION_ESQUEMA_3) {
      if (!(await this.tablasExisten(conexion, TABLAS_MIGRACION_3))) {
        await conexion.execute(`${MIGRACION_3}\n${MARCAR_VERSION_3}`, true);
      } else {
        await conexion.execute(MARCAR_VERSION_3, false);
      }
    }

    if (version < VERSION_ESQUEMA_4) {
      // Idempotente (sin tablas nuevas). executeSet: el trigger FTS tiene varias
      // sentencias y execute() lo partiría. Sin tabla FTS no se crea el trigger
      // (rompería cada UPDATE de partido); configurarBusqueda lo crea ya nuevo.
      const fts = (await this.existeTabla(conexion, 'partido_fts')) ? MIGRACION_4_FTS : [];
      await conexion.executeSet(
        [...MIGRACION_4, ...fts, MARCAR_VERSION_4].map((statement) => ({ statement, values: [] })),
        true,
      );
    }

    if (version < VERSION_ESQUEMA_5) {
      await conexion.executeSet(
        [...MIGRACION_5, MARCAR_VERSION_5].map((statement) => ({ statement, values: [] })),
        true,
      );
    }
  }

  private async vacuumInicial(conexion: SQLiteDBConnection): Promise<void> {
    try {
      await conexion.execute('VACUUM;', false);
    } catch (error) {
      // VACUUM puede fallar si el archivo está en uso; no impide usar la base.
      console.error('[DatabaseService] No se pudo ejecutar el VACUUM inicial.', error);
    }
  }

  private async aplicarIndices(conexion: SQLiteDBConnection): Promise<void> {
    if ((await this.leerAjuste(conexion, CLAVE_INDICES)) === VERSION_INDICES) {
      return;
    }
    let completos = true;
    for (const indice of INDICES_ESQUEMA) {
      try {
        await conexion.execute(indice, false);
      } catch (error) {
        completos = false;
        console.error(
          '[DatabaseService] No se pudo crear un índice complementario; se continúa sin él.',
          error,
        );
      }
    }
    // Si alguno falló no se marca: la próxima apertura lo reintenta.
    if (completos) {
      await this.guardarAjuste(conexion, CLAVE_INDICES, VERSION_INDICES);
    }
  }

  private async versionEsquema(conexion: SQLiteDBConnection): Promise<number> {
    const resultado = await conexion.query('PRAGMA user_version;');
    const fila = resultado.values?.[0] as FilaVersion | undefined;
    return fila?.user_version ?? 0;
  }

  private async tablasExisten(
    conexion: SQLiteDBConnection,
    tablas: readonly string[],
  ): Promise<boolean> {
    for (const tabla of tablas) {
      if (!(await this.existeTabla(conexion, tabla))) {
        return false;
      }
    }
    return true;
  }

  private async configurarBusqueda(conexion: SQLiteDBConnection): Promise<void> {
    this.ftsDisponible.set(false);

    if (!Capacitor.isNativePlatform()) {
      // En web sql.js no trae FTS5: se marca explícitamente para que la
      // búsqueda use LIKE.
      if ((await this.leerAjuste(conexion, CLAVE_FTS)) !== '0') {
        await this.guardarAjuste(conexion, CLAVE_FTS, '0');
      }
      return;
    }

    const ajuste = await this.leerAjuste(conexion, CLAVE_FTS);
    if (ajuste === '0') {
      return;
    }

    const existe = await this.existeTabla(conexion, 'partido_fts');

    if (existe) {
      if (ajuste !== '1') {
        await this.reconstruirBusqueda(conexion);
      }
      this.ftsDisponible.set(true);
      return;
    }

    try {
      // executeSet() no parte el SQL: necesario para los triggers FTS (el
      // plugin rompe el trigger AFTER UPDATE con más de una sentencia).
      await conexion.executeSet(
        BUSQUEDA_FTS_SENTENCIAS.map((statement) => ({ statement, values: [] })),
        true,
      );
      await this.reconstruirBusqueda(conexion);
      await this.guardarAjuste(conexion, CLAVE_FTS, '1');
      this.ftsDisponible.set(true);
    } catch (error) {
      // Algunos builds de SQLite/SQLCipher de Android no incluyen FTS5. No es
      // fatal: la búsqueda sigue funcionando con LIKE.
      console.error(
        '[DatabaseService] FTS5 no está disponible; la búsqueda usará LIKE.',
        error,
      );
      try {
        await conexion.execute('DROP TABLE IF EXISTS partido_fts;', false);
      } catch (errorLimpieza) {
        console.error('[DatabaseService] No se pudo limpiar la tabla FTS a medias.', errorLimpieza);
      }
      await this.guardarAjuste(conexion, CLAVE_FTS, '0');
    }
  }

  private async reconstruirBusqueda(conexion: SQLiteDBConnection): Promise<void> {
    try {
      await conexion.execute(REBUILD_BUSQUEDA_FTS, false);
      await this.guardarAjuste(conexion, CLAVE_FTS, '1');
    } catch (error) {
      // El índice queda vacío pero los triggers siguen funcionando para datos
      // nuevos: se registra y la próxima apertura reintenta.
      console.error('[DatabaseService] No se pudo reconstruir el índice FTS5.', error);
    }
  }

  private async existeTabla(conexion: SQLiteDBConnection, tabla: string): Promise<boolean> {
    const resultado = await conexion.query(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1;",
      [tabla],
    );
    const fila = resultado.values?.[0] as FilaTabla | undefined;
    return fila?.name === tabla;
  }

  private async guardarAjuste(
    conexion: SQLiteDBConnection,
    clave: string,
    valor: string,
  ): Promise<void> {
    await conexion.run(
      'INSERT INTO settings (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor;',
      [clave, valor],
      false,
    );
  }

  private async leerAjuste(conexion: SQLiteDBConnection, clave: string): Promise<string | null> {
    const resultado = await conexion.query('SELECT valor FROM settings WHERE clave = ? LIMIT 1;', [
      clave,
    ]);
    const fila = resultado.values?.[0] as { valor: string } | undefined;
    return fila?.valor ?? null;
  }

  private conexionAbierta(): SQLiteDBConnection {
    if (this.estado() !== 'abierta' || !this.conexion) {
      throw new Error(MENSAJE_BASE_DATOS_CERRADA);
    }
    return this.conexion;
  }

  /** Estado que corresponde a un fallo: 'no-disponible' sólo si falta el plugin. */
  private registrarFallo(mensaje: string, intento: number, causa?: unknown): void {
    if (intento !== this.intento) {
      return;
    }

    const detalle = mensaje.trim() || 'Error desconocido al abrir la base de datos.';
    const noDisponible = this.esFaltaDePlataforma(causa ?? detalle);

    this.error.set(detalle);
    this.estado.set(noDisponible ? 'no-disponible' : 'error');
    console.error(
      `[DatabaseService] No se pudo abrir la base de datos "${NOMBRE_BASE_DATOS}": ${detalle}`,
      causa ?? '',
    );
    this.diagnostics.marcar('db-error');
  }

  private esFaltaDePlataforma(causa: unknown): boolean {
    const mensaje = this.mensajeDeError(causa).toLowerCase();
    return (
      mensaje.includes('not implemented') ||
      mensaje.includes('jeep-sqlite') ||
      mensaje.includes('not available') ||
      mensaje.includes('no está disponible') ||
      mensaje.includes('cannot read properties')
    );
  }

  private mensajeDeError(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    if (typeof error === 'string') {
      return error;
    }
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }

  private async liberarConexion(): Promise<void> {
    const conexion = this.conexion;
    this.conexion = null;

    if (conexion) {
      try {
        await conexion.close();
      } catch (error) {
        console.error('[DatabaseService] No se pudo cerrar la conexión SQLite.', error);
      }
    }

    try {
      await this.sqlite.closeConnection(NOMBRE_BASE_DATOS, false);
    } catch (error) {
      console.error('[DatabaseService] No se pudo quitar la conexión del pool de SQLite.', error);
    }
  }

  private async descartarConexion(conexion: SQLiteDBConnection): Promise<void> {
    if (this.conexion === conexion) {
      this.conexion = null;
    }
    try {
      await conexion.close();
    } catch (error) {
      console.error('[DatabaseService] No se pudo cerrar una conexión descartada.', error);
    }
    try {
      await this.sqlite.closeConnection(NOMBRE_BASE_DATOS, false);
    } catch (error) {
      console.error('[DatabaseService] No se pudo quitar una conexión descartada del pool.', error);
    }
  }

  /** Corre una promesa de limpieza con tope de tiempo; nunca rechaza. */
  private async esperarConLimite<T>(
    promesa: Promise<T>,
    limiteMs: number,
    etiqueta: string,
  ): Promise<T | null> {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      const resultado = await Promise.race([
        promesa,
        new Promise<null>((resolver) => {
          temporizador = setTimeout(() => resolver(null), limiteMs);
        }),
      ]);
      if (resultado === null) {
        console.error(`[DatabaseService] ${etiqueta}`);
      }
      return resultado;
    } catch (error) {
      console.error(`[DatabaseService] ${etiqueta}`, error);
      return null;
    } finally {
      clearTimeout(temporizador);
    }
  }

  private async persistirWeb(): Promise<void> {
    if (Capacitor.getPlatform() !== 'web' || !this.conexion) {
      return;
    }
    try {
      await this.sqlite.saveToStore(NOMBRE_BASE_DATOS);
    } catch (error) {
      console.error('[DatabaseService] No se pudo persistir la base web (saveToStore).', error);
    }
  }
}
