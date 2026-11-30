export interface ConfigSync {
  url: string;
  email: string;
  token: string;
  userId: string;
}

/** Registro de las 4 colecciones v2 (contrato, regla 1). */
export interface RegistroPB {
  id: string;
  uuid: string;
  owner: string;
  deleted: boolean;
  updated_at_client: string;
  schema_version: number;
  payload: unknown;
  updated: string;
}

/** Lo que envía el cliente: sin owner en un PATCH. */
export interface CuerpoPB {
  uuid: string;
  owner?: string;
  deleted: boolean;
  updated_at_client: string;
  schema_version: number;
  payload: Record<string, unknown>;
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
    readonly datos: Record<string, { code?: string }> = {},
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

  /**
   * Renueva la sesión con `auth-refresh` (contrato §6). Con un token vencido PB
   * no responde 401 en los registros, solo acá: un 401/403 lanza PocketBaseError.
   */
  async authRefresh(url: string, token: string): Promise<{ token: string; userId: string }> {
    const respuesta = await this.peticion(
      `${this.normalizar(url)}/api/collections/users/auth-refresh`,
      { method: 'POST', headers: { ...this.cabeceras(token) } },
    );
    const datos = (await respuesta.json()) as { token?: string; record?: { id?: string } };
    return { token: datos.token ?? '', userId: datos.record?.id ?? '' };
  }

  /** Una página desde el cursor (regla 6); siempre página 1, el avance lo da el filtro. */
  async listar(
    url: string,
    token: string,
    coleccion: string,
    cursor = '',
    cursorId = '',
  ): Promise<RegistroPB[]> {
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
    const datos = (await respuesta.json()) as { items?: RegistroPB[] };
    return datos.items ?? [];
  }

  /** GET previo a cada subida (sección 5) para detectar conflictos. */
  async buscarPorUuid(
    url: string,
    token: string,
    coleccion: string,
    uuid: string,
  ): Promise<RegistroPB | null> {
    const parametros = new URLSearchParams({
      perPage: '1',
      skipTotal: '1',
      filter: `(uuid=${literalFiltro(uuid)})`,
    });
    const respuesta = await this.peticion(
      `${this.normalizar(url)}/api/collections/${coleccion}/records?${parametros.toString()}`,
      { headers: this.cabeceras(token) },
    );
    const datos = (await respuesta.json()) as { items?: RegistroPB[] };
    return datos.items?.[0] ?? null;
  }

  async crear(url: string, token: string, coleccion: string, cuerpo: CuerpoPB): Promise<RegistroPB> {
    return this.escribir(`${this.normalizar(url)}/api/collections/${coleccion}/records`, 'POST', token, cuerpo);
  }

  async actualizar(
    url: string,
    token: string,
    coleccion: string,
    id: string,
    cuerpo: CuerpoPB,
  ): Promise<RegistroPB> {
    const sinOwner: Partial<CuerpoPB> = { ...cuerpo };
    delete sinOwner.owner;
    return this.escribir(
      `${this.normalizar(url)}/api/collections/${coleccion}/records/${id}`,
      'PATCH',
      token,
      sinOwner,
    );
  }

  private async escribir(
    url: string,
    method: 'POST' | 'PATCH',
    token: string,
    cuerpo: Partial<CuerpoPB>,
  ): Promise<RegistroPB> {
    const respuesta = await this.peticion(url, {
      method,
      headers: { ...this.cabeceras(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    return (await respuesta.json()) as RegistroPB;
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
        let datos: Record<string, { code?: string }> = {};
        try {
          const cuerpo = (await respuesta.json()) as {
            message?: string;
            data?: Record<string, { code?: string }>;
          };
          mensaje = cuerpo.message ?? mensaje;
          datos = cuerpo.data ?? {};
        } catch {
          return Promise.reject(new PocketBaseError(mensaje, respuesta.status));
        }
        throw new PocketBaseError(mensaje, respuesta.status, datos);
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
