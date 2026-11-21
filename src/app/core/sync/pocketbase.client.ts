export interface ConfigSync {
  url: string;
  email: string;
  token: string;
  userId: string;
}

export interface RegistroRemoto {
  id: string;
  uuid: string;
  owner: string;
  fecha: string;
  rival: string;
  goles: number;
  asistencias: number;
  camiseta_uuid: string;
  camiseta_nombre: string;
  deleted: boolean;
  payload: unknown;
  updated_at_client: string;
  updated: string;
}

export interface DatosRemotos {
  uuid: string;
  owner: string;
  fecha: string;
  rival: string;
  goles: number;
  asistencias: number;
  camiseta_uuid: string;
  camiseta_nombre: string;
  deleted: boolean;
  payload: unknown;
  updated_at_client: string;
}

export interface RegistroEntidadRemoto {
  id: string;
  uuid: string;
  owner: string;
  nombre: string;
  deleted: boolean;
  payload: unknown;
  updated_at_client: string;
  updated: string;
}

export interface DatosEntidadRemotos {
  uuid: string;
  owner: string;
  nombre: string;
  deleted: boolean;
  payload: unknown;
  updated_at_client: string;
}

export interface SesionPocketBase {
  token: string;
  userId: string;
  email: string;
}

export class PocketBaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Registros por página al listar; si una página llega completa hay que pedir otra. */
export const POR_PAGINA = 200;

/** Literal de texto para un filtro de PocketBase: el valor no puede cerrar la comilla. */
export function literalFiltro(valor: string): string {
  // Uuids, fechas e ids nunca llevan "\": se quitan para que no escapen la comilla final.
  return `"${valor.replace(/\\/g, '').replace(/"/g, '\\"')}"`;
}

/**
 * Cursor compuesto (updated, id): varios registros pueden compartir `updated`
 * y un corte de página entre ellos no debe saltear ninguno.
 */
export function filtroCursor(cursor: string, cursorId: string): string {
  if (!cursor) {
    return '';
  }
  const actualizado = literalFiltro(cursor);
  if (!cursorId) {
    return `updated > ${actualizado}`;
  }
  return `(updated > ${actualizado} || (updated = ${actualizado} && id > ${literalFiltro(cursorId)}))`;
}

export class PocketBaseClient {
  async login(url: string, email: string, password: string): Promise<SesionPocketBase> {
    const respuesta = await this.peticion(
      `${this.normalizar(url)}/api/collections/users/auth-with-password`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: email, password }),
      },
    );
    const datos = (await respuesta.json()) as { token?: string; record?: { id?: string } };
    if (!datos.token) {
      throw new PocketBaseError('PocketBase no devolvió un token.', 401);
    }
    return { token: datos.token, userId: datos.record?.id ?? '', email };
  }

  async listar(
    url: string,
    token: string,
    cursor = '',
    cursorId = '',
  ): Promise<RegistroRemoto[]> {
    return this.listarColeccion<RegistroRemoto>(url, token, 'partidos_sync', cursor, cursorId);
  }

  async listarEntidades(
    url: string,
    token: string,
    coleccion: string,
    cursor = '',
    cursorId = '',
  ): Promise<RegistroEntidadRemoto[]> {
    return this.listarColeccion<RegistroEntidadRemoto>(url, token, coleccion, cursor, cursorId);
  }

  private async listarColeccion<T>(
    url: string,
    token: string,
    coleccion: string,
    cursor: string,
    cursorId: string,
  ): Promise<T[]> {
    const parametros = new URLSearchParams({
      perPage: String(POR_PAGINA),
      skipTotal: '1',
      sort: 'updated,id',
    });
    const filtro = filtroCursor(cursor, cursorId);
    if (filtro) {
      parametros.set('filter', filtro);
    }
    const respuesta = await this.peticion(
      `${this.normalizar(url)}/api/collections/${coleccion}/records?${parametros.toString()}`,
      { headers: this.cabeceras(token) },
    );
    const datos = (await respuesta.json()) as { items?: T[] };
    return datos.items ?? [];
  }

  async guardar(url: string, token: string, datos: DatosRemotos): Promise<RegistroRemoto> {
    const existente = await this.buscarPorUuid(url, token, datos.uuid);
    const cuerpo = JSON.stringify({
      uuid: datos.uuid,
      owner: datos.owner,
      fecha: datos.fecha,
      rival: datos.rival,
      goles: datos.goles,
      asistencias: datos.asistencias,
      camiseta_uuid: datos.camiseta_uuid,
      camiseta_nombre: datos.camiseta_nombre,
      deleted: datos.deleted,
      payload: datos.payload,
      updated_at_client: datos.updated_at_client,
    });

    const respuesta = await this.peticion(
      existente
        ? `${this.normalizar(url)}/api/collections/partidos_sync/records/${existente.id}`
        : `${this.normalizar(url)}/api/collections/partidos_sync/records`,
      {
        method: existente ? 'PATCH' : 'POST',
        headers: { ...this.cabeceras(token), 'Content-Type': 'application/json' },
        body: cuerpo,
      },
    );
    return (await respuesta.json()) as RegistroRemoto;
  }

  async marcarEliminado(
    url: string,
    token: string,
    uuid: string,
    actualizadoEn: string,
  ): Promise<void> {
    await this.marcarEliminadoColeccion(url, token, 'partidos_sync', uuid, actualizadoEn);
  }

  async guardarEntidad(
    url: string,
    token: string,
    coleccion: string,
    datos: DatosEntidadRemotos,
  ): Promise<RegistroEntidadRemoto> {
    const existente = await this.buscarPorUuidColeccion<RegistroEntidadRemoto>(
      url,
      token,
      coleccion,
      datos.uuid,
    );
    const cuerpo = JSON.stringify({
      uuid: datos.uuid,
      owner: datos.owner,
      nombre: datos.nombre,
      deleted: datos.deleted,
      payload: datos.payload,
      updated_at_client: datos.updated_at_client,
    });

    const respuesta = await this.peticion(
      existente
        ? `${this.normalizar(url)}/api/collections/${coleccion}/records/${existente.id}`
        : `${this.normalizar(url)}/api/collections/${coleccion}/records`,
      {
        method: existente ? 'PATCH' : 'POST',
        headers: { ...this.cabeceras(token), 'Content-Type': 'application/json' },
        body: cuerpo,
      },
    );
    return (await respuesta.json()) as RegistroEntidadRemoto;
  }

  async marcarEliminadoColeccion(
    url: string,
    token: string,
    coleccion: string,
    uuid: string,
    actualizadoEn: string,
  ): Promise<void> {
    const existente = await this.buscarPorUuidColeccion<RegistroEntidadRemoto>(
      url,
      token,
      coleccion,
      uuid,
    );
    if (!existente) {
      return;
    }
    await this.peticion(
      `${this.normalizar(url)}/api/collections/${coleccion}/records/${existente.id}`,
      {
        method: 'PATCH',
        headers: { ...this.cabeceras(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ deleted: true, updated_at_client: actualizadoEn }),
      },
    );
  }

  private async buscarPorUuid(
    url: string,
    token: string,
    uuid: string,
  ): Promise<RegistroRemoto | null> {
    return this.buscarPorUuidColeccion<RegistroRemoto>(url, token, 'partidos_sync', uuid);
  }

  private async buscarPorUuidColeccion<T>(
    url: string,
    token: string,
    coleccion: string,
    uuid: string,
  ): Promise<T | null> {
    const parametros = new URLSearchParams({
      perPage: '1',
      filter: `(uuid=${literalFiltro(uuid)})`,
    });
    const respuesta = await this.peticion(
      `${this.normalizar(url)}/api/collections/${coleccion}/records?${parametros.toString()}`,
      { headers: this.cabeceras(token) },
    );
    const datos = (await respuesta.json()) as { items?: T[] };
    return datos.items?.[0] ?? null;
  }

  private cabeceras(token: string): Record<string, string> {
    return { Authorization: token };
  }

  private normalizar(url: string): string {
    return url.trim().replace(/\/+$/, '');
  }

  private async peticion(url: string, opciones: RequestInit): Promise<Response> {
    const abortador = new AbortController();
    const temporizador = setTimeout(() => abortador.abort(), 15_000);
    try {
      const respuesta = await fetch(url, { ...opciones, signal: abortador.signal });
      if (!respuesta.ok) {
        let mensaje = `PocketBase respondió ${respuesta.status}.`;
        try {
          const cuerpo = (await respuesta.json()) as { message?: string };
          mensaje = cuerpo.message ?? mensaje;
        } catch {
          return Promise.reject(new PocketBaseError(mensaje, respuesta.status));
        }
        throw new PocketBaseError(mensaje, respuesta.status);
      }
      return respuesta;
    } catch (error) {
      if (error instanceof PocketBaseError) {
        throw error;
      }
      throw new PocketBaseError('No se pudo conectar con PocketBase.', 0);
    } finally {
      clearTimeout(temporizador);
    }
  }
}
