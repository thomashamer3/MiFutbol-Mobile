import { Injectable, inject, signal } from '@angular/core';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';

import { DatabaseService } from '../db/database.service';
import { Fila, numero, texto } from '../db/mappers';
import { CamisetaRepository } from '../db/repositories/camiseta.repository';
import { CanchaRepository } from '../db/repositories/cancha.repository';
import {
  PartidoParaSync,
  PartidoRepository,
} from '../db/repositories/partido.repository';
import { SettingsService } from '../settings/settings.service';
import { ahoraIso } from '../utils/ids';
import {
  DatosEntidadRemotos,
  DatosRemotos,
  POR_PAGINA,
  PocketBaseClient,
  PocketBaseError,
  RegistroEntidadRemoto,
  RegistroRemoto,
} from './pocketbase.client';
import {
  codigoResultado,
  codigoTipoPartido,
  normalizarPayloadRemoto,
  payloadEntidadParaEscritorio,
  payloadParaEscritorio,
} from './sync-payload';

const CLAVE_TOKEN = 'pocketbase_token';
const CLAVE_USER = 'pocketbase_user';
const CLAVE_URL = 'sync_url';
const CLAVE_EMAIL = 'sync_email';
const CLAVE_AUTO = 'sync_auto';
const CLAVE_CURSOR = 'sync_cursor';
const CLAVE_ULTIMA = 'sync_ultima';
const LIMITE_COLA = 50;
/** Subidas en paralelo por tanda. */
const TANDA_COLA = 4;
const COLECCION_CAMISETAS = 'camisetas_sync';
const COLECCION_BOTINES = 'botines_sync';
/** Cursor (`updated`) por colección; el id del último registro va en `<clave>_id`. */
const CLAVES_CURSOR = {
  partidos_sync: CLAVE_CURSOR,
  [COLECCION_CAMISETAS]: 'sync_cursor_camisetas',
  [COLECCION_BOTINES]: 'sync_cursor_botines',
} as const;

const CLAVES_RELACION = new Set(['canchaId', 'camisetaId', 'botinId', 'equipoId']);

type EntidadSync = 'camiseta' | 'botin';

export interface ConflictoSync {
  uuid: string;
  remotoJson: string;
  localJson: string;
  creadoEn: string;
}

@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly db = inject(DatabaseService);
  private readonly partidos = inject(PartidoRepository);
  private readonly canchas = inject(CanchaRepository);
  private readonly camisetas = inject(CamisetaRepository);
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
  /** "Subir todos": la próxima sync sube todas las camisetas/botines, no sólo los cambiados. */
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
      // Otro servidor u otra cuenta: los cursores y la última sync no le sirven.
      await this.reiniciarCursores();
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
    // Se toma al empezar: lo que se edite durante la sync entra en la próxima.
    const inicio = ahoraIso();
    try {
      // Un partido que falla no corta la sync: el resto se baja igual y el
      // error se informa al final.
      const fallidos = await this.procesarCola();
      await this.sincronizarEntidades();
      await this.descargar();
      await this.settings.guardar(CLAVE_ULTIMA, inicio);
      this.ultimaSync.set(inicio);
      this.subirEntidadesCompletas = false;
      if (fallidos > 0) {
        throw new Error(
          fallidos === 1
            ? '1 partido no se pudo subir; se reintentará.'
            : `${fallidos} partidos no se pudieron subir; se reintentarán.`,
        );
      }
    } catch (error) {
      this.error.set(
        error instanceof PocketBaseError
          ? error.message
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
      'SELECT uuid, remoto_json, local_json, creado_en FROM sync_conflictos ORDER BY creado_en DESC;',
    );
    return filas.map((fila) => ({
      uuid: texto(fila, 'uuid'),
      remotoJson: texto(fila, 'remoto_json'),
      localJson: texto(fila, 'local_json'),
      creadoEn: texto(fila, 'creado_en'),
    }));
  }

  async resolverConflicto(uuid: string, decision: 'local' | 'remoto'): Promise<void> {
    const conflictos = await this.db.consultar<Fila>(
      'SELECT remoto_json, local_json FROM sync_conflictos WHERE uuid = ? LIMIT 1;',
      [uuid],
    );
    const conflicto = conflictos[0];
    if (!conflicto) {
      return;
    }

    if (decision === 'remoto') {
      const remoto = JSON.parse(texto(conflicto, 'remoto_json')) as RegistroRemoto;
      await this.aplicarRemoto(remoto);
    }

    await this.db.ejecutar('DELETE FROM sync_conflictos WHERE uuid = ?;', [uuid]);
    // OR REPLACE: si ya hay otra fila 'pendiente' del mismo uuid/operación, queda una sola.
    await this.db.ejecutar(
      "UPDATE OR REPLACE sync_dirty SET estado = 'pendiente', siguiente_intento_en = NULL, ultimo_error = '' WHERE uuid = ?;",
      [uuid],
    );
    if (decision === 'local') {
      await this.partidos.reencolarUuid(uuid);
    }
    await this.actualizarEstado();
  }

  async actualizarEstado(): Promise<void> {
    const pendientes = await this.db
      .consultar<Fila>("SELECT COUNT(*) AS total FROM sync_dirty WHERE estado <> 'hecho';")
      .catch(() => []);
    const conflictos = await this.db
      .consultar<Fila>('SELECT COUNT(*) AS total FROM sync_conflictos;')
      .catch(() => []);
    const entidades = await this.contarEntidadesCambiadas().catch(() => 0);
    this.pendientes.set((pendientes[0] ? numero(pendientes[0], 'total') : 0) + entidades);
    this.conflictos.set(conflictos[0] ? numero(conflictos[0], 'total') : 0);
  }

  private async contarEntidadesCambiadas(): Promise<number> {
    const ultima = this.ultimaSync() ?? '';
    const filas = await this.db.consultar<Fila>(
      `SELECT COUNT(*) AS total FROM (
         SELECT id FROM camiseta WHERE actualizado_en > ?
         UNION ALL
         SELECT id FROM botin WHERE actualizado_en > ?
       );`,
      [ultima, ultima],
    );
    return filas[0] ? numero(filas[0], 'total') : 0;
  }

  /** Sube la cola y devuelve cuántos elementos fallaron (quedan para reintento). */
  private async procesarCola(): Promise<number> {
    const ahora = ahoraIso();
    let fallidos = 0;

    // La cola se vacía por páginas: "Subir todos" con más de 50 partidos
    // necesita varias consultas, no una sola. Los que fallan quedan con
    // `siguiente_intento_en` futuro y no vuelven a salir en esta pasada.
    for (;;) {
      const filas = await this.db.consultar<Fila>(
        `SELECT id, partido_id, uuid, operacion, intentos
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
    const partidoId = numero(fila, 'partido_id');
    const uuid = texto(fila, 'uuid');
    const operacion = texto(fila, 'operacion') === 'delete' ? 'delete' : 'upsert';
    const intentos = numero(fila, 'intentos');

    try {
      if (operacion === 'upsert') {
        const partido = await this.partidos.obtenerParaSync(partidoId);
        if (partido) {
          await this.cliente.guardar(this.url(), this.token, this.datosRemotos(partido));
        }
      } else {
        await this.cliente.marcarEliminado(this.url(), this.token, uuid, ahora);
      }
      await this.marcarHecho(id);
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

  private async descargar(): Promise<void> {
    await this.recorrerPaginas('partidos_sync', async (remoto) => {
      if (remoto.uuid) {
        await this.aplicarRemoto(remoto as RegistroRemoto);
      }
    });
  }

  /**
   * Recorre las páginas de una colección desde su cursor guardado. Cada página
   * se aplica en una transacción junto con su cursor: si la sync se corta, la
   * próxima retoma desde la última página aplicada.
   */
  private async recorrerPaginas(
    coleccion: keyof typeof CLAVES_CURSOR,
    aplicar: (remoto: RegistroEntidadRemoto | RegistroRemoto) => Promise<void>,
  ): Promise<void> {
    const clave = CLAVES_CURSOR[coleccion];
    const claveId = `${clave}_id`;
    const [guardado, guardadoId] = await Promise.all([
      this.settings.obtener(clave).catch(() => null),
      this.settings.obtener(claveId).catch(() => null),
    ]);
    let cursor = guardado ?? '';
    let cursorId = guardadoId ?? '';

    for (;;) {
      const remotos: (RegistroEntidadRemoto | RegistroRemoto)[] =
        coleccion === 'partidos_sync'
          ? await this.cliente.listar(this.url(), this.token, cursor, cursorId)
          : await this.cliente.listarEntidades(
              this.url(),
              this.token,
              coleccion,
              cursor,
              cursorId,
            );
      const ultimo = remotos.at(-1);
      if (ultimo) {
        await this.db.transaccion(async () => {
          for (const remoto of remotos) {
            await aplicar(remoto);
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

  private async reiniciarCursores(): Promise<void> {
    for (const clave of Object.values(CLAVES_CURSOR)) {
      await this.settings.eliminar(clave);
      await this.settings.eliminar(`${clave}_id`);
    }
    await this.settings.eliminar(CLAVE_ULTIMA);
    this.ultimaSync.set(null);
  }

  private async sincronizarEntidades(): Promise<void> {
    const camisetas = await this.descargarEntidades(COLECCION_CAMISETAS, 'camiseta');
    const botines = await this.descargarEntidades(COLECCION_BOTINES, 'botin');
    await this.subirEntidades(COLECCION_CAMISETAS, 'camiseta', camisetas);
    await this.subirEntidades(COLECCION_BOTINES, 'botin', botines);
  }

  /** Descarga las entidades cambiadas desde el cursor y devuelve uuid -> updated_at_client remoto. */
  private async descargarEntidades(
    coleccion: typeof COLECCION_CAMISETAS | typeof COLECCION_BOTINES,
    tipo: EntidadSync,
  ): Promise<Map<string, string>> {
    const actualizados = new Map<string, string>();
    await this.recorrerPaginas(coleccion, async (remoto) => {
      if (!remoto.uuid) {
        return;
      }
      actualizados.set(remoto.uuid, remoto.updated_at_client ?? '');
      await this.aplicarEntidadRemota(tipo, remoto as RegistroEntidadRemoto);
    });
    return actualizados;
  }

  private async aplicarEntidadRemota(
    tipo: EntidadSync,
    remoto: RegistroEntidadRemoto,
  ): Promise<void> {
    const actualizado = remoto.updated_at_client || ahoraIso();
    if (remoto.deleted) {
      const local = await this.db.consultar<Fila>(
        tipo === 'camiseta'
          ? 'SELECT actualizado_en FROM camiseta WHERE uuid = ? LIMIT 1;'
          : 'SELECT actualizado_en FROM botin WHERE uuid = ? LIMIT 1;',
        [remoto.uuid],
      );
      if (local[0] && texto(local[0], 'actualizado_en') > actualizado) {
        return;
      }
      if (tipo === 'camiseta') {
        await this.db.ejecutar(
          `UPDATE camiseta SET eliminado = 1, activa = 0, predeterminada = 0,
             actualizado_en = ? WHERE uuid = ?;`,
          [actualizado, remoto.uuid],
        );
      } else {
        await this.db.ejecutar(
          `UPDATE botin SET eliminado = 1, activa = 0, predeterminado = 0,
             actualizado_en = ? WHERE uuid = ?;`,
          [actualizado, remoto.uuid],
        );
      }
      return;
    }

    const payload = normalizarPayloadRemoto(remoto.payload);
    const nombre = this.textoPayload(payload, 'nombre') || remoto.nombre;
    const tabla = tipo === 'camiseta' ? 'camiseta' : 'botin';
    let localExiste = false;
    let localActualizado = '';

    const porUuid = await this.db.consultar<Fila>(
      `SELECT uuid, actualizado_en FROM ${tabla} WHERE uuid = ? LIMIT 1;`,
      [remoto.uuid],
    );
    if (porUuid[0]) {
      localExiste = true;
      localActualizado = texto(porUuid[0], 'actualizado_en');
    } else if (nombre) {
      // Si el escritorio creó la misma camiseta/botín antes de sincronizar,
      // tiene otro UUID: se adopta el UUID remoto para no duplicar la entidad.
      const porNombre = await this.db.consultar<Fila>(
        `SELECT uuid, actualizado_en FROM ${tabla}
         WHERE nombre = ? COLLATE NOCASE AND eliminado = 0
         ORDER BY actualizado_en DESC LIMIT 1;`,
        [nombre],
      );
      if (porNombre[0]) {
        localExiste = true;
        localActualizado = texto(porNombre[0], 'actualizado_en');
        const uuidLocal = texto(porNombre[0], 'uuid');
        if (uuidLocal) {
          await this.db.ejecutar(
            `UPDATE ${tabla} SET uuid = ? WHERE uuid = ?;`,
            [remoto.uuid, uuidLocal],
          );
        }
      }
    }

    if (localExiste && localActualizado && actualizado <= localActualizado) {
      return;
    }

    if (tipo === 'camiseta') {
      const colorPrincipal = this.textoPayload(payload, 'colorPrincipal');
      const colorSecundario = this.textoPayload(payload, 'colorSecundario');
      const marca = this.textoPayload(payload, 'marca');
      const modelo = this.textoPayload(payload, 'modelo');
      const temporada = this.textoPayload(payload, 'temporada');
      const estadoFisico = this.textoPayload(payload, 'estadoFisico');
      const fechaCompra = this.textoPayload(payload, 'fechaCompra');
      const costo = this.numeroPayload(payload, 'costoCentavos', 0);
      const observaciones = this.textoPayload(payload, 'observaciones');
      const proveedor = this.textoPayload(payload, 'proveedor');
      const fueRegalo = this.booleanoPayload(payload, 'fueRegalo', false) ? 1 : 0;
      const regaloDe = this.textoPayload(payload, 'regaloDe');
      const activa = this.booleanoPayload(payload, 'activa', true) ? 1 : 0;

      if (localExiste) {
        await this.db.ejecutar(
          `UPDATE camiseta SET nombre = ?, color_principal = ?, color_secundario = ?,
             marca = ?, modelo = ?, temporada = ?, estado_fisico = ?, fecha_compra = ?,
             costo_centavos = ?, observaciones = ?, proveedor = ?, fue_regalo = ?,
             regalo_de = ?, activa = ?, eliminado = 0, actualizado_en = ?
           WHERE uuid = ?;`,
          [
            nombre,
            colorPrincipal,
            colorSecundario,
            marca,
            modelo,
            temporada,
            estadoFisico,
            fechaCompra,
            costo,
            observaciones,
            proveedor,
            fueRegalo,
            regaloDe,
            activa,
            actualizado,
            remoto.uuid,
          ],
        );
      } else {
        await this.db.ejecutar(
          `INSERT INTO camiseta (
             uuid, nombre, color_principal, color_secundario, marca, modelo, temporada,
             estado_fisico, fecha_compra, costo_centavos, observaciones, proveedor,
             fue_regalo, regalo_de, imagen_ruta, predeterminada, sorteada, activa,
             eliminado, creado_en, actualizado_en
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, 0, ?, 0, ?, ?);`,
          [
            remoto.uuid,
            nombre,
            colorPrincipal,
            colorSecundario,
            marca,
            modelo,
            temporada,
            estadoFisico,
            fechaCompra,
            costo,
            observaciones,
            proveedor,
            fueRegalo,
            regaloDe,
            activa,
            actualizado,
            actualizado,
          ],
        );
      }
      return;
    }

    const marca = this.textoPayload(payload, 'marca');
    const modelo = this.textoPayload(payload, 'modelo');
    const talla = this.textoPayload(payload, 'talla');
    const superficie = this.textoPayload(payload, 'superficie');
    const estadoFisico = this.textoPayload(payload, 'estadoFisico');
    const fechaCompra = this.textoPayload(payload, 'fechaCompra');
    const costo = this.numeroPayload(payload, 'costoCentavos', 0);
    const activa = this.booleanoPayload(payload, 'activa', true) ? 1 : 0;

    if (localExiste) {
      await this.db.ejecutar(
        `UPDATE botin SET nombre = ?, marca = ?, modelo = ?, talla = ?, superficie = ?,
           estado_fisico = ?, fecha_compra = ?, costo_centavos = ?, activa = ?,
           eliminado = 0, actualizado_en = ?
         WHERE uuid = ?;`,
        [nombre, marca, modelo, talla, superficie, estadoFisico, fechaCompra, costo, activa, actualizado, remoto.uuid],
      );
    } else {
      await this.db.ejecutar(
        `INSERT INTO botin (
           uuid, nombre, marca, modelo, talla, superficie, estado_fisico, fecha_compra,
           costo_centavos, imagen_ruta, predeterminado, sorteada, activa, eliminado,
           creado_en, actualizado_en
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, 0, ?, 0, ?, ?);`,
        [remoto.uuid, nombre, marca, modelo, talla, superficie, estadoFisico, fechaCompra, costo, activa, actualizado, actualizado],
      );
    }
  }

  private async subirEntidades(
    coleccion: string,
    tipo: EntidadSync,
    remotos: Map<string, string>,
  ): Promise<void> {
    // Sólo lo cambiado desde la última sync (todo si nunca hubo una, o tras "Subir todos").
    const desde = this.subirEntidadesCompletas ? '' : (this.ultimaSync() ?? '');
    const filas = await this.db.consultar<Fila>(
      tipo === 'camiseta'
        ? `SELECT uuid, nombre, color_principal, color_secundario, marca, modelo,
             temporada, estado_fisico, fecha_compra, costo_centavos, observaciones,
             proveedor, fue_regalo, regalo_de, activa, eliminado, actualizado_en
           FROM camiseta WHERE actualizado_en > ?;`
        : `SELECT uuid, nombre, marca, modelo, talla, superficie, estado_fisico,
             fecha_compra, costo_centavos, activa, eliminado, actualizado_en
           FROM botin WHERE actualizado_en > ?;`,
      [desde],
    );

    for (const fila of filas) {
      const uuid = texto(fila, 'uuid');
      if (!uuid) {
        continue;
      }
      const actualizado = texto(fila, 'actualizado_en') || ahoraIso();
      const remotoActualizado = remotos.get(uuid);
      if (remotoActualizado && remotoActualizado >= actualizado) {
        continue;
      }
      const eliminado = numero(fila, 'eliminado') === 1;
      if (eliminado) {
        // Con cursor, `remotos` sólo trae lo cambiado: el cliente ya ignora los
        // uuids que no existen en el servidor.
        await this.cliente.marcarEliminadoColeccion(
          this.url(),
          this.token,
          coleccion,
          uuid,
          actualizado,
        );
        continue;
      }

      const nombre = texto(fila, 'nombre');
      const datos =
        tipo === 'camiseta'
          ? {
              nombre,
              colorPrincipal: texto(fila, 'color_principal'),
              colorSecundario: texto(fila, 'color_secundario'),
              marca: texto(fila, 'marca'),
              modelo: texto(fila, 'modelo'),
              temporada: texto(fila, 'temporada'),
              estadoFisico: texto(fila, 'estado_fisico'),
              fechaCompra: texto(fila, 'fecha_compra'),
              costoCentavos: numero(fila, 'costo_centavos'),
              observaciones: texto(fila, 'observaciones'),
              proveedor: texto(fila, 'proveedor'),
              fueRegalo: numero(fila, 'fue_regalo') === 1,
              regaloDe: texto(fila, 'regalo_de'),
              activa: numero(fila, 'activa') === 1,
            }
          : {
              nombre,
              marca: texto(fila, 'marca'),
              modelo: texto(fila, 'modelo'),
              talla: texto(fila, 'talla'),
              superficie: texto(fila, 'superficie'),
              estadoFisico: texto(fila, 'estado_fisico'),
              fechaCompra: texto(fila, 'fecha_compra'),
              costoCentavos: numero(fila, 'costo_centavos'),
              activa: numero(fila, 'activa') === 1,
            };

      const datosRemotos: DatosEntidadRemotos = {
        uuid,
        owner: this.userId,
        nombre,
        deleted: false,
        payload: payloadEntidadParaEscritorio(datos),
        updated_at_client: actualizado,
      };
      await this.cliente.guardarEntidad(this.url(), this.token, coleccion, datosRemotos);
    }
  }

  private async aplicarRemoto(remoto: RegistroRemoto): Promise<void> {
    const local = await this.partidos.obtenerPorUuid(remoto.uuid);
    if (remoto.deleted) {
      if (local) {
        await this.partidos.eliminar(local.id);
      }
      return;
    }

    if (local && (!remoto.updated_at_client || remoto.updated_at_client <= local.actualizadoEn)) {
      // Lo local es igual o más nuevo (p. ej. lo que acabamos de subir): nada que aplicar.
      return;
    }

    const payload = normalizarPayloadRemoto(remoto.payload);

    if (local) {
      const pendiente = await this.db.consultar<Fila>(
        "SELECT id FROM sync_dirty WHERE uuid = ? AND operacion = 'upsert' AND estado <> 'hecho' LIMIT 1;",
        [remoto.uuid],
      );
      if (pendiente[0]) {
        await this.registrarConflicto(remoto, local);
        return;
      }
      await this.partidos.actualizar(local.id, this.cambiosDesdePayload(payload), {
        encolar: false,
      });
      return;
    }

    const ids = await this.resolverRelaciones(remoto, payload);

    await this.partidos.crear(
      {
        canchaId: ids.canchaId,
        camisetaId: ids.camisetaId,
        fechaHora: remoto.fecha || this.textoPayload(payload, 'fechaHora') || ahoraIso(),
        goles: remoto.goles ?? this.numeroPayload(payload, 'goles', 0),
        asistencias: remoto.asistencias ?? this.numeroPayload(payload, 'asistencias', 0),
        resultado: this.resultadoPayload(payload),
        tipoPartido: this.tipoPartidoPayload(payload),
        rivalNombre: remoto.rival || this.textoPayload(payload, 'rivalNombre'),
        estado: 'finalizado',
        ...this.cambiosDesdePayload(payload),
      },
      { uuid: remoto.uuid, encolar: false, origen: 'sync' },
    );
  }

  private async registrarConflicto(
    remoto: RegistroRemoto,
    local: { id: number; uuid: string } | null,
  ): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `INSERT INTO sync_conflictos (uuid, partido_id, remoto_json, local_json, creado_en)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(uuid) DO UPDATE SET
         remoto_json = excluded.remoto_json,
         local_json = excluded.local_json,
         creado_en = excluded.creado_en;`,
      [
        remoto.uuid,
        local?.id ?? null,
        JSON.stringify(remoto),
        JSON.stringify(local ?? {}),
        ahora,
      ],
    );
    // OR REPLACE: varias filas del mismo uuid/operación colapsan en una sola 'conflicto'.
    await this.db.ejecutar(
      "UPDATE OR REPLACE sync_dirty SET estado = 'conflicto' WHERE uuid = ?;",
      [remoto.uuid],
    );
  }

  /**
   * Resuelve cancha y camiseta del partido remoto. Los IDs locales de otro
   * dispositivo no sirven, así que se busca por UUID y, si el escritorio no lo
   * envía, por nombre. Si la entidad no existe se crea para no perder partidos.
   */
  private async resolverRelaciones(
    remoto: RegistroRemoto,
    payload: Record<string, unknown>,
  ): Promise<{ canchaId: number; camisetaId: number }> {
    const canchaId = await this.resolverCancha(
      this.textoPayload(payload, 'canchaUuid'),
      this.textoPayload(payload, 'canchaNombre'),
    );
    const camisetaId = await this.resolverCamiseta(
      this.textoPayload(payload, 'camisetaUuid') || remoto.camiseta_uuid,
      this.textoPayload(payload, 'camisetaNombre') || remoto.camiseta_nombre,
    );
    return { canchaId, camisetaId };
  }

  private async resolverCancha(uuid: string, nombre: string): Promise<number> {
    const porUuid = await this.buscarIdPorUuid('cancha', uuid);
    if (porUuid) {
      return porUuid;
    }
    const nombreLimpio = nombre.trim();
    const porNombre = await this.buscarIdPorNombre('cancha', nombreLimpio);
    if (porNombre) {
      return porNombre;
    }
    const creada = await this.canchas.crear({ nombre: nombreLimpio || 'Sin cancha' });
    return creada.id;
  }

  private async resolverCamiseta(uuid: string, nombre: string): Promise<number> {
    const porUuid = await this.buscarIdPorUuid('camiseta', uuid);
    if (porUuid) {
      return porUuid;
    }
    const nombreLimpio = nombre.trim();
    const porNombre = await this.buscarIdPorNombre('camiseta', nombreLimpio);
    if (porNombre) {
      return porNombre;
    }
    const creada = await this.camisetas.crear({ nombre: nombreLimpio || 'Sin camiseta' });
    return creada.id;
  }

  private async buscarIdPorUuid(
    tabla: 'cancha' | 'camiseta',
    uuid: string,
  ): Promise<number> {
    if (!uuid) {
      return 0;
    }
    const filas = await this.db.consultar<Fila>(
      `SELECT id FROM ${tabla} WHERE uuid = ? AND eliminado = 0 LIMIT 1;`,
      [uuid],
    );
    return filas[0] ? numero(filas[0], 'id') : 0;
  }

  private async buscarIdPorNombre(
    tabla: 'cancha' | 'camiseta',
    nombre: string,
  ): Promise<number> {
    if (!nombre) {
      return 0;
    }
    const filas = await this.db.consultar<Fila>(
      `SELECT id FROM ${tabla}
       WHERE nombre = ? COLLATE NOCASE AND eliminado = 0
       ORDER BY id ASC LIMIT 1;`,
      [nombre],
    );
    return filas[0] ? numero(filas[0], 'id') : 0;
  }

  private resultadoPayload(payload: Record<string, unknown>): 0 | 1 | 2 | 3 {
    const valor = payload['resultado'];
    if (valor === 1 || valor === 2 || valor === 3) {
      return valor;
    }
    if (typeof valor === 'string') {
      return codigoResultado(valor);
    }
    return 0;
  }

  private tipoPartidoPayload(payload: Record<string, unknown>): 1 | 2 | 3 {
    const valor = payload['tipoPartido'];
    if (valor === 2 || valor === 3) {
      return valor;
    }
    if (typeof valor === 'string') {
      return codigoTipoPartido(valor);
    }
    return 1;
  }

  private datosRemotos(partido: PartidoParaSync): DatosRemotos {
    return {
      uuid: partido.uuid,
      owner: this.userId,
      fecha: partido.fechaHora,
      rival: partido.rivalNombre,
      goles: partido.goles,
      asistencias: partido.asistencias,
      camiseta_uuid: partido.camisetaUuid,
      camiseta_nombre: partido.camisetaNombre,
      deleted: false,
      payload: payloadParaEscritorio(partido),
      updated_at_client: partido.actualizadoEn,
    };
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

  private numeroPayload(
    payload: Record<string, unknown>,
    clave: string,
    porDefecto: number,
  ): number {
    const valor = payload[clave];
    return typeof valor === 'number' ? valor : porDefecto;
  }

  private textoPayload(payload: Record<string, unknown>, clave: string): string {
    const valor = payload[clave];
    return typeof valor === 'string' ? valor : '';
  }

  private booleanoPayload(
    payload: Record<string, unknown>,
    clave: string,
    porDefecto: boolean,
  ): boolean {
    const valor = payload[clave];
    if (typeof valor === 'boolean') {
      return valor;
    }
    if (typeof valor === 'number') {
      return valor !== 0;
    }
    if (typeof valor === 'string') {
      return valor === '1' || valor.toLowerCase() === 'true';
    }
    return porDefecto;
  }

  private cambiosDesdePayload(payload: Record<string, unknown>): Record<string, unknown> {
    const cambios: Record<string, unknown> = {};
    const excluir = new Set([
      'id',
      'uuid',
      'creadoEn',
      'actualizadoEn',
      'eliminado',
      'eliminadoEn',
      'origen',
    ]);
    for (const [clave, valor] of Object.entries(payload)) {
      if (!excluir.has(clave) && !CLAVES_RELACION.has(clave)) {
        cambios[clave] = valor;
      }
    }
    return cambios;
  }
}
