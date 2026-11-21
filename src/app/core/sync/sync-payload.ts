export function codigoResultado(valor: string): 0 | 1 | 2 | 3 {
  const resultado = valor.trim().toLowerCase();
  if (resultado === 'victoria' || resultado === 'ganado' || resultado === 'gano') {
    return 1;
  }
  if (resultado === 'empate') {
    return 2;
  }
  if (resultado === 'derrota' || resultado === 'perdido') {
    return 3;
  }
  return 0;
}

export function textoResultado(valor: number): string {
  if (valor === 1) {
    return 'victoria';
  }
  if (valor === 2) {
    return 'empate';
  }
  if (valor === 3) {
    return 'derrota';
  }
  return '';
}

export function textoTipoPartido(valor: number): string {
  if (valor === 2) {
    return 'torneo';
  }
  if (valor === 3) {
    return 'entrenamiento';
  }
  return 'amistoso';
}

export function codigoTipoPartido(valor: string): 1 | 2 | 3 {
  const tipo = valor.trim().toLowerCase();
  if (tipo === 'torneo') {
    return 2;
  }
  if (tipo === 'entrenamiento') {
    return 3;
  }
  return 1;
}

/** Convierte el payload del escritorio (snake_case, enums de texto) al modelo móvil. */
export function normalizarPayloadRemoto(payload: unknown): Record<string, unknown> {
  let datos = payload;
  if (typeof datos === 'string') {
    try {
      datos = JSON.parse(datos);
    } catch {
      return {};
    }
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    return {};
  }

  const normalizado: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(datos as Record<string, unknown>)) {
    const camel = clave.includes('_')
      ? clave.replace(/_([a-z0-9])/g, (_coincidencia, letra: string) => letra.toUpperCase())
      : clave;
    normalizado[camel] = valor;
  }

  const resultado = normalizado['resultado'];
  if (typeof resultado === 'string') {
    normalizado['resultado'] = codigoResultado(resultado);
  }
  const tipoPartido = normalizado['tipoPartido'];
  if (typeof tipoPartido === 'string') {
    normalizado['tipoPartido'] = codigoTipoPartido(tipoPartido);
  }
  return normalizado;
}

/** Convierte un objeto camelCase a las columnas snake_case de MiFutbolC. */
export function payloadEntidadParaEscritorio(datos: object): Record<string, unknown> {
  const resultado: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(datos)) {
    const snake = clave.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`);
    resultado[snake] = valor;
  }
  return resultado;
}

/**
 * Prepara el payload para el escritorio: MiFutbolC espera columnas snake_case
 * y los enums de resultado/tipo como texto. El móvil lo vuelve a normalizar al
 * recibirlo, así que el mismo payload sirve para ambos destinos.
 */
export function payloadParaEscritorio(partido: object): Record<string, unknown> {
  const datos = partido as Record<string, unknown>;
  const payload = payloadEntidadParaEscritorio(datos);
  payload['resultado'] = textoResultado(Number(datos['resultado']));
  payload['tipo_partido'] = textoTipoPartido(Number(datos['tipoPartido']));
  return payload;
}
