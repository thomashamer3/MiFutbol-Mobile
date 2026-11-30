import { Injectable, inject, signal } from '@angular/core';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';

import { DatabaseService } from '../db/database.service';
import { Fila, numero, texto, textoNulo } from '../db/mappers';
import { FinanciamientoRepository } from '../db/repositories/financiamiento.repository';
import { PartidoRepository } from '../db/repositories/partido.repository';
import { SettingsService } from '../settings/settings.service';
import { ahoraIso } from '../utils/ids';
import {
  CuerpoPB,
  POR_PAGINA,
  PocketBaseClient,
  PocketBaseError,
  RegistroPB,
} from './pocketbase.client';
import {
  COLECCIONES,
  ENTIDADES_SYNC,
  EntidadSync,
  SCHEMA_VERSION,
  columnasSync,
  comoPayload,
  parsearPayload,
  payloadValido,
  serializarPayload,
} from './sync-payload';

const CLAVE_TOKEN = 'pocketbase_token';
const CLAVE_USER = 'pocketbase_user';
const CLAVE_URL = 'sync_url';
const CLAVE_EMAIL = 'sync_email';
const CLAVE_AUTO = 'sync_auto';
const CLAVE_ULTIMA = 'sync_ultima';
const LIMITE_COLA = 50;
/** Subidas en paralelo por tanda. */
const TANDA_COLA = 4;
/** Cursor (`updated`) por colección; el id del último registro va en `<clave>_id`. */
const CLAVES_CURSOR: Readonly<Record<EntidadSync, string>> = {
  cancha: 'sync_cursor_canchas',
  camiseta: 'sync_cursor_camisetas',
  botin: 'sync_cursor_botines',
  partido: 'sync_cursor',
};

/**
 * Filas locales que nunca viajan: destino de una relación pendiente cuando la
 * FK del partido es NOT NULL (regla 10). El botín es nullable y queda en NULL.
 */
const SIN_RELACION = {
  cancha: { uuid: 'local-sin-cancha', nombre: 'Sin cancha' },
  camiseta: { uuid: 'local-sin-camiseta', nombre: 'Sin camiseta' },
} as const;

/** Cancha/camiseta/botín con un cambio local que el servidor todavía no tiene. */
const SQL_PENDIENTE =
  "(sync_base IS NULL OR sync_base <> actualizado_en) AND uuid NOT LIKE 'local-%'";

type Resultado = 'ok' | 'conflicto';

export interface ConflictoSync {
  entidad: EntidadSync;
  uuid: string;
  remotoJson: string;
  localJson: string;
  creadoEn: string;
}

function entidadDe(valor: string): EntidadSync {
  return ENTIDADES_SYNC.find((entidad) => entidad === valor) ?? 'partido';
}

/**
 * Sync con PocketBase según el contrato v2 (`MiFutbolServidor/CONTRATO_SYNC.md`):
 * primero baja y después sube, en el orden cancha → camiseta → botín → partido.
 * Los partidos se suben desde la cola `sync_dirty`; cancha, camiseta y botín
 * están pendientes cuando `actualizado_en` difiere de `sync_base`.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly db = inject(DatabaseService);
  private readonly partidos = inject(PartidoRepository);
  private readonly finanzas = inject(FinanciamientoRepository);
  private readonly settings = inject(SettingsService);
  private readonly cliente = new PocketBaseClient();

  readonly configurada = signal(false);
  readonly url = signal('');
  readonly email = signal('');
  readonly autoSync = signal(false);
  readonly sincronizando = signal(false);
  readonly pendientes = signal(0);
  readonly conflictos = signal(0);
  readonly ultimaSync = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  private token = '';
  private userId = '';
  /** "Subir todos": la próxima sync revisa todas las canchas/camisetas/botines, no sólo los cambiados. */
  private subirEntidadesCompletas = false;

  async inicializar(): Promise<void> {
    const leer = (clave: string) => this.settings.obtener(clave).catch(() => null);
    const [url, email, auto, ultima, token, user] = await Promise.all([
      leer(CLAVE_URL),
      leer(CLAVE_EMAIL),
      leer(CLAVE_AUTO),
      leer(CLAVE_ULTIMA),
      Preferences.get({ key: CLAVE_TOKEN }).catch(() => ({ value: null })),
      Preferences.get({ key: CLAVE_USER }).catch(() => ({ value: null })),
    ]);
    this.url.set(url ?? '');
    this.email.set(email ?? '');
    this.autoSync.set(auto === '1');
    this.ultimaSync.set(ultima);
    this.token = token.value ?? '';
    this.userId = user.value ?? '';
    this.configurada.set(Boolean(this.url() && this.token));
    await this.actualizarEstado();
  }

  async login(url: string, email: string, password: string): Promise<void> {
    this.error.set(null);
    const sesion = await this.cliente.login(url, email, password);
    if (url.trim() !== this.url() || email.trim() !== this.email()) {
      // Otro servidor u otra cuenta: los cursores y lo acordado con el anterior no le sirven.
      await this.olvidarServidor();
    }
    this.token = sesion.token;
    this.userId = sesion.userId;
    this.url.set(url.trim());
    this.email.set(email.trim());
    this.configurada.set(true);
    await this.settings.guardar(CLAVE_URL, this.url());
    await this.settings.guardar(CLAVE_EMAIL, this.email());
    await Preferences.set({ key: CLAVE_TOKEN, value: this.token });
    await Preferences.set({ key: CLAVE_USER, value: this.userId });
    await this.actualizarEstado();
  }

  async logout(): Promise<void> {
    this.token = '';
    this.userId = '';
    this.configurada.set(false);
    await Preferences.remove({ key: CLAVE_TOKEN }).catch(() => undefined);
    await Preferences.remove({ key: CLAVE_USER }).catch(() => undefined);
    await this.actualizarEstado();
  }

  async cambiarAutoSync(activo: boolean): Promise<void> {
    this.autoSync.set(activo);
    await this.settings.guardar(CLAVE_AUTO, activo ? '1' : '0');
  }

  async subirTodos(): Promise<void> {
    await this.partidos.reencolarTodos();
    this.subirEntidadesCompletas = true;
    await this.sincronizar();
  }

  async sincronizar(): Promise<void> {
    if (!this.configurada() || this.sincronizando()) {
      return;
    }

    this.sincronizando.set(true);
    this.error.set(null);
    const inicio = ahoraIso();
    try {
      // Sección 6: renovar la sesión antes de tocar cursores o la cola. Un
      // 401/403 de auth-refresh corta la sync sin mover nada.
      const sesion = await this.cliente.authRefresh(this.url(), this.token);
      if (sesion.token) {
        this.token = sesion.token;
        await Preferences.set({ key: CLAVE_TOKEN, value: sesion.token });
      }
      if (sesion.userId) {
        this.userId = sesion.userId;
        await Preferences.set({ key: CLAVE_USER, value: sesion.userId });
      }
      // Regla 7: todo baja antes de subir. Un error de red al bajar corta la sync.
      for (const entidad of ENTIDADES_SYNC) {
        await this.bajar(entidad);
      }
      // Un registro que falla al subir no corta la sync: el error se informa al final.
      let fallidos = 0;
      for (const entidad of ENTIDADES_SYNC) {
        fallidos += entidad === 'partido' ? await this.procesarCola() : await this.subirEntidades(entidad);
      }
      await this.settings.guardar(CLAVE_ULTIMA, inicio);
      this.ultimaSync.set(inicio);
      this.subirEntidadesCompletas = false;
      if (fallidos > 0) {
        throw new Error(
          fallidos === 1
            ? '1 cambio no se pudo subir; se reintentará.'
            : `${fallidos} cambios no se pudieron subir; se reintentarán.`,
        );
      }
    } catch (error) {
      const sesionVencida =
        error instanceof PocketBaseError && (error.status === 401 || error.status === 403);
      this.error.set(
        sesionVencida
          ? 'Sesión vencida. Ingresá correo y contraseña de nuevo.'
          : error instanceof Error
            ? error.message
            : 'No se pudo sincronizar.',
      );
    } finally {
      this.sincronizando.set(false);
      await this.actualizarEstado();
    }
  }

  async autoSyncSiCorresponde(): Promise<void> {
    if (!this.configurada() || !this.autoSync() || this.pendientes() === 0) {
      return;
    }
    const red = await Network.getStatus().catch(() => ({ connected: false }));
    if (!red.connected) {
      return;
    }
    await this.sincronizar();
  }

  async listarConflictos(): Promise<ConflictoSync[]> {
    const filas = await this.db.consultar<Fila>(
      'SELECT entidad, uuid, remoto_json, local_json, creado_en FROM sync_conflictos ORDER BY creado_en DESC;',
    );
    return filas.map((fila) => ({
      entidad: entidadDe(texto(fila, 'entidad')),
      uuid: texto(fila, 'uuid'),
      remotoJson: texto(fila, 'remoto_json'),
      localJson: texto(fila, 'local_json'),
      creadoEn: texto(fila, 'creado_en'),
    }));
  }

  /** Resolución manual (sección 5): en ambos casos se borra el conflicto. */
  async resolverConflicto(uuid: string, decision: 'local' | 'remoto'): Promise<void> {
    const filas = await this.db.consultar<Fila>(
      'SELECT entidad, remoto_json FROM sync_conflictos WHERE uuid = ? LIMIT 1;',
      [uuid],
    );
    const conflicto = filas[0];
    if (!conflicto) {
      return;
    }
    const entidad = entidadDe(texto(conflicto, 'entidad'));
    const remoto = JSON.parse(texto(conflicto, 'remoto_json')) as RegistroPB;

    await this.db.transaccion(async () => {
      if (decision === 'remoto') {
        await this.aplicarRemoto(entidad, remoto, true);
        if (entidad === 'partido') {
          await this.db.ejecutar('DELETE FROM sync_dirty WHERE uuid = ?;', [uuid]);
        }
      } else {
        // La próxima subida pisa al servidor: la base pasa a ser la versión remota.
        await this.db.ejecutar(
          `UPDATE ${entidad} SET sync_base = ?, actualizado_en = ? WHERE uuid = ?;`,
          [remoto.updated_at_client, ahoraIso(), uuid],
        );
        if (entidad === 'partido') {
          // OR REPLACE: si ya hay otra fila 'pendiente' del mismo uuid/operación, queda una sola.
          await this.db.ejecutar(
            "UPDATE OR REPLACE sync_dirty SET estado = 'pendiente', siguiente_intento_en = NULL, ultimo_error = '' WHERE uuid = ?;",
            [uuid],
          );
          await this.partidos.reencolarUuid(uuid);
        }
      }
      await this.db.ejecutar('DELETE FROM sync_conflictos WHERE uuid = ?;', [uuid]);
    });
    await this.actualizarEstado();
  }

  async actualizarEstado(): Promise<void> {
    const pendientes = await this.db
      .consultar<Fila>(
        `SELECT (SELECT COUNT(*) FROM sync_dirty WHERE estado <> 'hecho')
           + (SELECT COUNT(*) FROM cancha WHERE ${SQL_PENDIENTE})
           + (SELECT COUNT(*) FROM camiseta WHERE ${SQL_PENDIENTE})
           + (SELECT COUNT(*) FROM botin WHERE ${SQL_PENDIENTE}) AS total;`,
      )
      .catch(() => []);
    const conflictos = await this.db
      .consultar<Fila>('SELECT COUNT(*) AS total FROM sync_conflictos;')
      .catch(() => []);
    this.pendientes.set(pendientes[0] ? numero(pendientes[0], 'total') : 0);
    this.conflictos.set(conflictos[0] ? numero(conflictos[0], 'total') : 0);
  }

  // ---------------------------------------------------------------- bajada

  /**
   * Recorre las páginas de una colección desde su cursor guardado (regla 6).
   * Cada página se aplica en una transacción junto con su cursor: si la sync se
   * corta, la próxima retoma desde la última página aplicada.
   */
  private async bajar(entidad: EntidadSync): Promise<void> {
    const clave = CLAVES_CURSOR[entidad];
    const claveId = `${clave}_id`;
    const [guardado, guardadoId] = await Promise.all([
      this.settings.obtener(clave).catch(() => null),
      this.settings.obtener(claveId).catch(() => null),
    ]);
    let cursor = guardado ?? '';
    let cursorId = guardadoId ?? '';

    for (;;) {
      const remotos = await this.cliente.listar(
        this.url(),
        this.token,
        COLECCIONES[entidad],
        cursor,
        cursorId,
      );
      const ultimo = remotos.at(-1);
      if (ultimo) {
        await this.db.transaccion(async () => {
          for (const remoto of remotos) {
            await this.aplicarRemoto(entidad, remoto);
          }
          await this.settings.guardar(clave, ultimo.updated);
          await this.settings.guardar(claveId, ultimo.id);
        });
        cursor = ultimo.updated;
        cursorId = ultimo.id;
      }
      if (remotos.length < POR_PAGINA) {
        break;
      }
    }
  }

  /**
   * `aplicar_remoto` de la sección 5: LWW por `updated_at_client` y conflicto
   * contra `sync_base` si hay un cambio local pendiente. Nunca encola nada
   * (regla 9). `forzar` = el usuario eligió la versión remota de un conflicto.
   */
  private async aplicarRemoto(entidad: EntidadSync, remoto: RegistroPB, forzar = false): Promise<void> {
    if (!remoto.uuid || remoto.uuid.startsWith('local-')) {
      return;
    }
    const payload = comoPayload(remoto.payload);
    if (!remoto.deleted && !payloadValido(entidad, payload)) {
      console.warn(`[SyncService] ${COLECCIONES[entidad]} ${remoto.uuid}: payload inválido, no se aplica.`);
      return;
    }
    const filas = await this.db.consultar<Fila>(
      `SELECT id, actualizado_en, sync_base FROM ${entidad} WHERE uuid = ? LIMIT 1;`,
      [remoto.uuid],
    );
    const local = filas[0];
    const marca = remoto.updated_at_client;
    if (!local) {
      if (!remoto.deleted) {
        await this.escribirRemoto(entidad, null, remoto, payload);
      }
      return;
    }

    const actualizado = texto(local, 'actualizado_en');
    const base = textoNulo(local, 'sync_base');
    if (!forzar && (await this.hayPendiente(entidad, remoto.uuid, actualizado, base))) {
      if (marca === base) {
        return; // el servidor no cambió desde lo acordado
      }
      if (marca === actualizado) {
        await this.fijarBase(entidad, remoto.uuid, marca); // es nuestra misma versión
        return;
      }
      await this.registrarConflicto(entidad, remoto);
      return;
    }
    if (forzar || marca > actualizado) {
      await this.escribirRemoto(entidad, numero(local, 'id'), remoto, payload);
    } else if (marca === actualizado) {
      await this.fijarBase(entidad, remoto.uuid, marca); // eco: no se aplica
    }
    // Si es menor, lo local es más nuevo y sin pendiente: se ignora.
  }

  private async hayPendiente(
    entidad: EntidadSync,
    uuid: string,
    actualizado: string,
    base: string | null,
  ): Promise<boolean> {
    if (entidad !== 'partido') {
      return base === null || base !== actualizado;
    }
    const filas = await this.db.consultar<Fila>(
      "SELECT id FROM sync_dirty WHERE uuid = ? AND estado <> 'hecho' LIMIT 1;",
      [uuid],
    );
    return filas.length > 0;
  }

  /** Inserta (id null) o actualiza la fila local con el registro remoto, sin encolar. */
  private async escribirRemoto(
    entidad: EntidadSync,
    id: number | null,
    remoto: RegistroPB,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const marca = remoto.updated_at_client;
    if (remoto.deleted) {
      // Lápida (sección 4): en Ionic borrar es mandar a la papelera; cancha,
      // camiseta y botín además quedan inactivos, como al borrarlos acá.
      const extra =
        entidad === 'partido'
          ? ''
          : `activa = 0, ${entidad === 'camiseta' ? 'predeterminada = 0, ' : entidad === 'botin' ? 'predeterminado = 0, ' : ''}`;
      await this.db.ejecutar(
        `UPDATE ${entidad} SET ${extra}eliminado = 1, eliminado_en = COALESCE(eliminado_en, ?),
           actualizado_en = ?, sync_base = ?, sync_payload = '{}' WHERE id = ?;`,
        [ahoraIso(), marca, marca, id],
      );
      return;
    }

    const parseado = parsearPayload(entidad, payload);
    const valores: Record<string, unknown> = {};
    for (const columna of columnasSync(entidad)) {
      valores[columna] = parseado[columna];
    }
    Object.assign(valores, {
      eliminado: 0,
      eliminado_en: null,
      actualizado_en: marca,
      sync_base: marca,
      sync_payload: JSON.stringify(payload),
    });
    if (entidad === 'partido') {
      // Lo que baja siempre se guarda como finalizado (contrato, 2.4).
      Object.assign(valores, await this.idsRelaciones(parseado), { estado: 'finalizado' });
    }

    if (id === null) {
      Object.assign(valores, { uuid: remoto.uuid, creado_en: marca });
      if (entidad === 'partido') {
        valores['origen'] = 'sync';
      }
      const columnas = Object.keys(valores);
      const resultado = await this.db.ejecutar(
        `INSERT INTO ${entidad} (${columnas.join(', ')}) VALUES (${columnas.map(() => '?').join(', ')});`,
        columnas.map((columna) => valores[columna]),
      );
      id = resultado.ultimoId ?? 0;
    } else {
      const columnas = Object.keys(valores);
      await this.db.ejecutar(
        `UPDATE ${entidad} SET ${columnas.map((columna) => `${columna} = ?`).join(', ')} WHERE id = ?;`,
        [...columnas.map((columna) => valores[columna]), id],
      );
    }

    if (entidad === 'partido') {
      await this.finanzas.sincronizarGastoPartido(
        id,
        String(valores['fecha_hora']),
        Number(valores['precio_centavos']),
        `Partido #${id}`,
      );
    } else {
      await this.resolverPendientes(entidad, remoto.uuid, id);
    }
  }

  /** Relaciones del partido solo por uuid (regla 10); nunca por nombre. */
  private async idsRelaciones(
    parseado: Record<string, unknown>,
  ): Promise<{ cancha_id: number; camiseta_id: number; botin_id: number | null }> {
    return {
      cancha_id:
        (await this.idPorUuid('cancha', parseado['cancha_uuid'])) ??
        (await this.idSinRelacion('cancha')),
      camiseta_id:
        (await this.idPorUuid('camiseta', parseado['camiseta_uuid'])) ??
        (await this.idSinRelacion('camiseta')),
      botin_id: await this.idPorUuid('botin', parseado['botin_uuid']),
    };
  }

  private async idPorUuid(tabla: Exclude<EntidadSync, 'partido'>, uuid: unknown): Promise<number | null> {
    if (typeof uuid !== 'string' || uuid === '') {
      return null;
    }
    const filas = await this.db.consultar<Fila>(`SELECT id FROM ${tabla} WHERE uuid = ? LIMIT 1;`, [
      uuid,
    ]);
    return filas[0] ? numero(filas[0], 'id') : null;
  }

  /** "Sin cancha" / "Sin camiseta": inactiva, ya acordada y excluida de la subida por su uuid `local-`. */
  private async idSinRelacion(tabla: 'cancha' | 'camiseta'): Promise<number> {
    const { uuid, nombre } = SIN_RELACION[tabla];
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `INSERT OR IGNORE INTO ${tabla} (uuid, nombre, activa, creado_en, actualizado_en, sync_base)
       VALUES (?, ?, 0, ?, ?, ?);`,
      [uuid, nombre, ahora, ahora, ahora],
    );
    return (await this.idPorUuid(tabla, uuid)) ?? 0;
  }

  /**
   * Llegó una cancha/camiseta/botín: los partidos que la pedían en su
   * `sync_payload` y quedaron con la relación pendiente pasan a apuntarle.
   */
  private async resolverPendientes(
    entidad: Exclude<EntidadSync, 'partido'>,
    uuid: string,
    id: number,
  ): Promise<void> {
    const columna = `${entidad}_id`;
    const pendiente =
      entidad === 'botin'
        ? 'botin_id IS NULL'
        : `${columna} = (SELECT id FROM ${entidad} WHERE uuid = '${SIN_RELACION[entidad].uuid}')`;
    await this.db.ejecutar(
      `UPDATE partido SET ${columna} = ? WHERE ${pendiente} AND instr(sync_payload, ?) > 0;`,
      [id, `"${entidad}_uuid":${JSON.stringify(uuid)}`],
    );
  }

  private async fijarBase(entidad: EntidadSync, uuid: string, marca: string): Promise<void> {
    await this.db.ejecutar(`UPDATE ${entidad} SET sync_base = ? WHERE uuid = ?;`, [marca, uuid]);
  }

  private async registrarConflicto(entidad: EntidadSync, remoto: RegistroPB): Promise<void> {
    const local = (
      await this.db.consultar<Fila>(`SELECT * FROM ${entidad} WHERE uuid = ? LIMIT 1;`, [remoto.uuid])
    )[0];
    await this.db.ejecutar(
      `INSERT INTO sync_conflictos (entidad, uuid, partido_id, remoto_json, local_json, creado_en)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(uuid) DO UPDATE SET
         entidad = excluded.entidad,
         remoto_json = excluded.remoto_json,
         local_json = excluded.local_json,
         creado_en = excluded.creado_en;`,
      [
        entidad,
        remoto.uuid,
        entidad === 'partido' && local ? numero(local, 'id') : null,
        JSON.stringify(remoto),
        JSON.stringify(local ?? {}),
        ahoraIso(),
      ],
    );
    if (entidad === 'partido') {
      // OR REPLACE: varias filas del mismo uuid/operación colapsan en una sola 'conflicto'.
      await this.db.ejecutar("UPDATE OR REPLACE sync_dirty SET estado = 'conflicto' WHERE uuid = ?;", [
        remoto.uuid,
      ]);
    }
  }

  // ---------------------------------------------------------------- subida

  /** Sube la cola de partidos y devuelve cuántos elementos fallaron (quedan para reintento). */
  private async procesarCola(): Promise<number> {
    const ahora = ahoraIso();
    let fallidos = 0;

    // La cola se vacía por páginas: "Subir todos" con más de 50 partidos
    // necesita varias consultas. Los que fallan quedan con
    // `siguiente_intento_en` futuro y no vuelven a salir en esta pasada.
    for (;;) {
      const filas = await this.db.consultar<Fila>(
        `SELECT id, uuid, intentos, actualizado_en
         FROM sync_dirty
         WHERE estado IN ('pendiente', 'error')
           AND (siguiente_intento_en IS NULL OR siguiente_intento_en <= ?)
         ORDER BY id ASC
         LIMIT ?;`,
        [ahora, LIMITE_COLA],
      );

      // Las filas de un mismo uuid (p. ej. upsert y luego delete) van en orden
      // y en serie; uuids distintos se suben en paralelo por tandas.
      const porUuid = new Map<string, Fila[]>();
      for (const fila of filas) {
        const uuid = texto(fila, 'uuid');
        porUuid.set(uuid, [...(porUuid.get(uuid) ?? []), fila]);
      }
      const grupos = [...porUuid.values()];
      for (let inicio = 0; inicio < grupos.length; inicio += TANDA_COLA) {
        await Promise.all(
          grupos.slice(inicio, inicio + TANDA_COLA).map(async (grupo) => {
            for (const fila of grupo) {
              if (!(await this.subirElemento(fila, ahora))) {
                fallidos += 1;
                break;
              }
            }
          }),
        );
      }

      if (filas.length < LIMITE_COLA) {
        break;
      }
    }
    return fallidos;
  }

  private async subirElemento(fila: Fila, ahora: string): Promise<boolean> {
    const id = numero(fila, 'id');
    const intentos = numero(fila, 'intentos');
    try {
      // Upsert o delete da igual: se sube el estado actual de la fila (o su lápida).
      const resultado = await this.subir('partido', texto(fila, 'uuid'), texto(fila, 'actualizado_en'));
      if (resultado === 'ok') {
        await this.marcarHecho(id);
      }
      return true;
    } catch (error) {
      const siguiente = new Date(Date.now() + this.espera(intentos + 1)).toISOString();
      // OR REPLACE: puede existir ya una fila 'error' del mismo uuid/operación
      // (índice único uuid+operacion+estado); esta la reemplaza.
      await this.db.ejecutar(
        `UPDATE OR REPLACE sync_dirty SET estado = 'error', intentos = ?, siguiente_intento_en = ?,
         ultimo_error = ?, actualizado_en = ? WHERE id = ?;`,
        [
          intentos + 1,
          siguiente,
          error instanceof Error ? error.message : 'Error de sync',
          ahora,
          id,
        ],
      );
      return false;
    }
  }

  /** Sube cancha/camiseta/botín pendientes y devuelve cuántos fallaron (se reintentan en la próxima sync). */
  private async subirEntidades(entidad: Exclude<EntidadSync, 'partido'>): Promise<number> {
    const filtro = this.subirEntidadesCompletas ? "uuid NOT LIKE 'local-%'" : SQL_PENDIENTE;
    const filas = await this.db.consultar<Fila>(
      `SELECT uuid FROM ${entidad}
       WHERE ${filtro} AND uuid NOT IN (SELECT uuid FROM sync_conflictos) ORDER BY id;`,
    );
    let fallidos = 0;
    for (const fila of filas) {
      try {
        await this.subir(entidad, texto(fila, 'uuid'), null);
      } catch (error) {
        fallidos += 1;
        console.error(`[SyncService] No se pudo subir ${entidad} ${texto(fila, 'uuid')}.`, error);
      }
    }
    return fallidos;
  }

  /**
   * `subir` de la sección 5: GET previo y PATCH si existe, POST si no.
   * `marcaCola` es la marca de la fila de la cola, para la lápida de un
   * partido que ya se purgó localmente.
   */
  private async subir(
    entidad: EntidadSync,
    uuid: string,
    marcaCola: string | null,
    reintento = false,
  ): Promise<Resultado> {
    const coleccion = COLECCIONES[entidad];
    const local = await this.filaParaSubir(entidad, uuid);
    if (entidad === 'partido' && local?.['estado'] === 'borrador') {
      return 'ok'; // un borrador no se sube; entra en la cola al finalizarse
    }
    const actualizado = local ? texto(local, 'actualizado_en') : (marcaCola ?? ahoraIso());
    const base = local ? textoNulo(local, 'sync_base') : null;

    const remoto = await this.cliente.buscarPorUuid(this.url(), this.token, coleccion, uuid);
    if (remoto && remoto.updated_at_client === actualizado) {
      if (local) {
        await this.fijarBase(entidad, uuid, actualizado); // ya estaba subido
      }
      return 'ok';
    }
    if (remoto && remoto.updated_at_client !== base) {
      await this.registrarConflicto(entidad, remoto); // alguien subió en el medio
      return 'conflicto';
    }

    const deleted = !local || numero(local, 'eliminado') === 1;
    const preservado = typeof local?.['sync_payload'] === 'string' ? comoPayload(local['sync_payload']) : null;
    const cuerpo: CuerpoPB = {
      uuid,
      owner: this.userId,
      deleted,
      updated_at_client: actualizado,
      schema_version: SCHEMA_VERSION,
      payload: deleted || !local ? {} : serializarPayload(entidad, local, preservado),
    };
    try {
      if (remoto) {
        await this.cliente
          .actualizar(this.url(), this.token, coleccion, remoto.id, cuerpo)
          .catch((error: unknown) => {
            if (error instanceof PocketBaseError && error.status === 404) {
              return this.cliente.crear(this.url(), this.token, coleccion, cuerpo);
            }
            throw error;
          });
      } else {
        await this.cliente.crear(this.url(), this.token, coleccion, cuerpo);
      }
    } catch (error) {
      // Otro dispositivo lo creó entre el GET y el POST: se repite una vez como PATCH.
      const duplicado =
        error instanceof PocketBaseError &&
        error.status === 400 &&
        error.datos['uuid']?.code === 'validation_not_unique';
      if (duplicado && !remoto && !reintento) {
        return this.subir(entidad, uuid, marcaCola, true);
      }
      throw error;
    }
    if (local) {
      await this.db.ejecutar(`UPDATE ${entidad} SET sync_base = ?, sync_payload = ? WHERE uuid = ?;`, [
        actualizado,
        JSON.stringify(cuerpo.payload),
        uuid,
      ]);
    }
    return 'ok';
  }

  /** Fila local con las claves del payload; en el partido, las relaciones como uuid (regla 10). */
  private async filaParaSubir(entidad: EntidadSync, uuid: string): Promise<Fila | null> {
    if (entidad !== 'partido') {
      const filas = await this.db.consultar<Fila>(`SELECT * FROM ${entidad} WHERE uuid = ? LIMIT 1;`, [
        uuid,
      ]);
      return filas[0] ?? null;
    }
    const filas = await this.db.consultar<Fila>(
      `SELECT p.*, c.uuid AS rel_cancha, k.uuid AS rel_camiseta, b.uuid AS rel_botin
       FROM partido p
       LEFT JOIN cancha c ON c.id = p.cancha_id
       LEFT JOIN camiseta k ON k.id = p.camiseta_id
       LEFT JOIN botin b ON b.id = p.botin_id
       WHERE p.uuid = ? LIMIT 1;`,
      [uuid],
    );
    const fila = filas[0];
    if (!fila) {
      return null;
    }
    const pedido = comoPayload(fila['sync_payload']);
    return {
      ...fila,
      cancha_uuid: await this.valorRelacion('cancha', fila['rel_cancha'], pedido['cancha_uuid']),
      camiseta_uuid: await this.valorRelacion('camiseta', fila['rel_camiseta'], pedido['camiseta_uuid']),
      botin_uuid: await this.valorRelacion('botin', fila['rel_botin'], pedido['botin_uuid']),
    };
  }

  /**
   * uuid real de la relación; si es la fila "Sin ..." (o NULL), el uuid que
   * pedía el servidor mientras siga sin existir localmente (pendiente), o null.
   */
  private async valorRelacion(
    tabla: Exclude<EntidadSync, 'partido'>,
    uuidLocal: unknown,
    pedido: unknown,
  ): Promise<string | null> {
    if (typeof uuidLocal === 'string' && uuidLocal !== '' && !uuidLocal.startsWith('local-')) {
      return uuidLocal;
    }
    if (typeof pedido === 'string' && pedido !== '' && (await this.idPorUuid(tabla, pedido)) === null) {
      return pedido;
    }
    return null;
  }

  /** Otro servidor u otra cuenta: nada está acordado con él y todo se vuelve a subir. */
  private async olvidarServidor(): Promise<void> {
    for (const clave of Object.values(CLAVES_CURSOR)) {
      await this.settings.eliminar(clave);
      await this.settings.eliminar(`${clave}_id`);
    }
    await this.settings.eliminar(CLAVE_ULTIMA);
    this.ultimaSync.set(null);
    for (const entidad of ENTIDADES_SYNC) {
      await this.db.ejecutar(`UPDATE ${entidad} SET sync_base = NULL WHERE uuid NOT LIKE 'local-%';`);
    }
    await this.partidos.reencolarTodos();
  }

  /**
   * Se borra la fila en lugar de marcarla 'hecho': por el índice único
   * (uuid, operacion, estado) una segunda fila 'hecho' del mismo partido
   * chocaba y abortaba la sync.
   */
  private async marcarHecho(id: number): Promise<void> {
    await this.db.ejecutar('DELETE FROM sync_dirty WHERE id = ?;', [id]);
  }

  private espera(intentos: number): number {
    return Math.min(5 * 60_000, 30_000 * 2 ** Math.max(0, intentos - 1));
  }
}
