/**
 * Payload del contrato de sync v2 (`MiFutbolServidor/CONTRATO_SYNC.md`, secciones 2 y 3).
 *
 * Cada entidad es una lista de campos. La clave del payload es también la
 * columna local (salvo las relaciones `*_uuid`, que el SyncService resuelve a
 * ids). `parsear` lleva el valor JSON al valor local (códigos de Ionic) y
 * `serializar` hace lo inverso con el texto canónico.
 */
import { fechaHoraLocal } from '../utils/fechas';

export type EntidadSync = 'cancha' | 'camiseta' | 'botin' | 'partido';
export type Payload = Record<string, unknown>;

/** Orden de bajada y de subida (regla 7): las relaciones llegan antes que el partido. */
export const ENTIDADES_SYNC: readonly EntidadSync[] = ['cancha', 'camiseta', 'botin', 'partido'];

export const COLECCIONES: Readonly<Record<EntidadSync, string>> = {
  cancha: 'canchas_sync',
  camiseta: 'camisetas_sync',
  botin: 'botines_sync',
  partido: 'partidos_sync',
};

export const SCHEMA_VERSION = 2;

interface Campo {
  clave: string;
  /** Sólo en las claves obligatorias: tipo JSON válido. */
  valido?: (valor: unknown) => boolean;
  parsear: (valor: unknown) => unknown;
  serializar: (local: unknown) => unknown;
}

const esTexto = (valor: unknown): valor is string => typeof valor === 'string';
const esNumero = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor);

function texto(clave: string, obligatorio = false): Campo {
  return {
    clave,
    valido: obligatorio ? esTexto : undefined,
    parsear: (valor) => (esTexto(valor) ? valor : ''),
    serializar: (local) => (local === null || local === undefined ? '' : String(local)),
  };
}

function entero(clave: string, defecto = 0, obligatorio = false): Campo {
  return {
    clave,
    valido: obligatorio ? Number.isInteger : undefined,
    parsear: (valor) => (Number.isInteger(valor) ? valor : defecto),
    serializar: (local) => (esNumero(local) ? Math.trunc(local) : defecto),
  };
}

/** integer|null; `nulo` es cómo lo guarda Ionic (-1 en marcadores y horarios, NULL en weather_code). */
function enteroNulo(clave: string, nulo: number | null): Campo {
  return {
    clave,
    parsear: (valor) => (Number.isInteger(valor) ? valor : nulo),
    serializar: (local) => (esNumero(local) && local !== nulo ? Math.trunc(local) : null),
  };
}

function real(clave: string): Campo {
  return {
    clave,
    parsear: (valor) => (esNumero(valor) ? valor : null),
    serializar: (local) => (esNumero(local) ? local : null),
  };
}

/** boolean; Ionic guarda 0/1. */
function booleano(clave: string, defecto: boolean): Campo {
  return {
    clave,
    parsear: (valor) => (typeof valor === 'boolean' ? Number(valor) : Number(defecto)),
    serializar: (local) => local === 1 || local === true,
  };
}

/**
 * Enum de texto canónico. `bajar` va del canónico al valor local (puede
 * degradar varios canónicos a un mismo código) y `subir` del local al
 * canónico; sin `subir` se invierte `bajar`. Un local desconocido sube como el
 * canónico del valor por defecto (o null si no lo tiene).
 */
function enumerado(
  clave: string,
  bajar: Record<string, string | number>,
  defectoLocal: string | number,
  subir?: Record<string, string>,
): Campo {
  const mapaBajar = new Map(Object.entries(bajar));
  const mapaSubir = new Map<unknown, string>(
    subir
      ? Object.entries(subir).map(([local, canonico]) => [mapaLocal(local, defectoLocal), canonico])
      : [...mapaBajar].map(([canonico, local]) => [local, canonico]),
  );
  return {
    clave,
    parsear: (valor) => (esTexto(valor) ? (mapaBajar.get(valor) ?? defectoLocal) : defectoLocal),
    serializar: (local) => mapaSubir.get(local) ?? mapaSubir.get(defectoLocal) ?? null,
  };
}

/** Las claves de un objeto son texto: se devuelven como número si el local es numérico. */
function mapaLocal(clave: string, ejemplo: string | number): string | number {
  return typeof ejemplo === 'number' ? Number(clave) : clave;
}

/** array<enum>: Ionic guarda un solo texto; toma el primer valor reconocido (regla de no degradar conserva el resto). */
function lista(clave: string, bajar: Record<string, string>): Campo {
  const mapaBajar = new Map(Object.entries(bajar));
  const mapaSubir = new Map([...mapaBajar].map(([canonico, local]) => [local, canonico]));
  return {
    clave,
    parsear: (valor) =>
      Array.isArray(valor)
        ? (valor.map((item) => (esTexto(item) ? mapaBajar.get(item) : undefined)).find(Boolean) ?? '')
        : '',
    serializar: (local) => {
      const canonico = mapaSubir.get(String(local ?? ''));
      return canonico ? [canonico] : [];
    },
  };
}

/** `*_uuid` (regla 10): el SyncService pone en la fila el uuid resuelto o el pendiente. */
function relacion(clave: string): Campo {
  const uuid = (valor: unknown) => (esTexto(valor) && valor !== '' ? valor : null);
  return { clave, parsear: uuid, serializar: uuid };
}

function fechaHora(clave: string): Campo {
  return {
    clave,
    valido: esTexto,
    parsear: (valor) => (esTexto(valor) ? fechaHoraLocal(valor) : ''),
    serializar: (local) => fechaHoraLocal(esTexto(local) ? local : ''),
  };
}

const TIPO_CANCHA = {
  futbol_5: 'Fútbol 5',
  futbol_7: 'Fútbol 7',
  futbol_8: 'Fútbol 8',
  futbol_11: 'Fútbol 11',
  otro: 'Otro',
};

const SUPERFICIE = {
  natural: 'Césped natural',
  sintetico: 'Césped sintético',
  cemento: 'Cemento',
  tierra: 'Tierra',
  otra: 'Otro',
};

const CAMPOS: Readonly<Record<EntidadSync, readonly Campo[]>> = {
  cancha: [
    texto('nombre', true),
    texto('telefono'),
    texto('direccion'),
    texto('localidad'),
    real('latitud'),
    real('longitud'),
    lista('tipo_cancha', TIPO_CANCHA),
    lista('superficie', SUPERFICIE),
    enumerado('techada_estado', { si: 'Sí', no: 'No', parcial: 'Parcial', no_se: 'NO SE' }, 'NO SE'),
    booleano('tiene_iluminacion', false),
    enteroNulo('horario_apertura_min', -1),
    enteroNulo('horario_cierre_min', -1),
    entero('precio_hora_dia_centavos'),
    entero('precio_hora_noche_centavos'),
    booleano('tiene_vestuarios', false),
    booleano('tiene_duchas', false),
    booleano('tiene_buffet', false),
    booleano('tiene_estacionamiento', false),
    entero('cantidad_canchas', 1),
    booleano('tiene_grabacion', false),
    texto('estado'),
    texto('descripcion'),
    booleano('activa', true),
  ],
  camiseta: [
    texto('nombre', true),
    texto('color_principal'),
    texto('color_secundario'),
    texto('marca'),
    texto('modelo'),
    texto('temporada'),
    texto('estado_fisico'),
    texto('fecha_compra'),
    entero('costo_centavos'),
    texto('observaciones'),
    texto('proveedor'),
    booleano('fue_regalo', false),
    texto('regalo_de'),
    booleano('activa', true),
  ],
  botin: [
    texto('nombre', true),
    texto('marca'),
    texto('modelo'),
    texto('talla'),
    texto('superficie'),
    texto('estado_fisico'),
    texto('fecha_compra'),
    entero('costo_centavos'),
    booleano('activa', true),
  ],
  partido: [
    fechaHora('fecha_hora'),
    entero('goles', 0, true),
    entero('asistencias', 0, true),
    relacion('cancha_uuid'),
    relacion('camiseta_uuid'),
    relacion('botin_uuid'),
    enumerado('resultado', { victoria: 1, empate: 2, derrota: 3 }, 0),
    enteroNulo('goles_equipo', -1),
    enteroNulo('goles_rival', -1),
    entero('diferencia_gol'),
    entero('goles_en_contra'),
    // shortcut: Ionic no tiene "no sé"; null baja como false y la regla de no degradar lo conserva.
    booleano('atajaste_todo_el_partido', false),
    enumerado('tipo_partido', { amistoso: 1, torneo: 2, entrenamiento: 3 }, 1),
    texto('rival_nombre'),
    texto('tipo_rival'),
    enumerado(
      'formato_partido',
      { futbol_5: 'Futbol 5', futbol_7: 'Futbol 7', futbol_8: 'Futbol 8', futbol_11: 'Futbol 11' },
      '',
    ),
    texto('posicion_jugada'),
    entero('minutos_jugados'),
    entero('rendimiento_general'),
    entero('cansancio'),
    entero('estado_animo'),
    entero('intensidad'),
    entero('esfuerzo_percibido'),
    entero('rating_tecnico'),
    entero('rating_fisico'),
    entero('rating_mental'),
    entero('dolor_fisico'),
    entero('arbitraje_score'),
    texto('arbitraje'),
    texto('condicion_cancha'),
    enumerado('estado_cancha', { excelente: 1, buena: 2, regular: 3, mala: 4, pesima: 5 }, 0),
    // Ionic tiene 6 climas (sección 3.5): los demás se degradan al bajar.
    enumerado(
      'clima',
      {
        despejado: 1,
        nublado: 2,
        lluvia: 3,
        ventoso: 4,
        mucho_calor: 6,
        mucho_frio: 5,
        frio: 5,
        calor: 6,
        llovizna_leve: 3,
        lluvia_moderada: 3,
        lluvia_fuerte: 3,
        cancha_inundada: 3,
      },
      0,
      { 1: 'despejado', 2: 'nublado', 3: 'lluvia', 4: 'ventoso', 5: 'frio', 6: 'calor' },
    ),
    enumerado(
      'dia',
      { madrugada: 1, manana: 2, mediodia: 3, tarde: 4, atardecer: 5, noche: 6 },
      0,
    ),
    enumerado('tarjeta', { ninguna: 1, amarilla: 2, roja: 3 }, 1),
    entero('precio_centavos'),
    texto('comentario_personal'),
    texto('lo_mejor'),
    texto('que_mejorar'),
    texto('eventos_clave'),
    texto('tags'),
    texto('goles_detalle'),
    texto('asistencias_detalle'),
    real('temperatura_c'),
    real('apparent_temp_c'),
    real('precip_mm'),
    real('wind_kmh'),
    enteroNulo('weather_code', null),
    texto('clima_json'),
    booleano('favorito', false),
  ],
};

/** Columnas locales que escribe el sync (las relaciones `*_uuid` no son columnas). */
export function columnasSync(entidad: EntidadSync): string[] {
  return CAMPOS[entidad].map((campo) => campo.clave).filter((clave) => !clave.endsWith('_uuid'));
}

/** Normaliza el `payload` de PB a objeto (puede llegar como texto o basura). */
export function comoPayload(valor: unknown): Payload {
  let datos = valor;
  if (typeof datos === 'string') {
    try {
      datos = JSON.parse(datos);
    } catch {
      return {};
    }
  }
  return datos && typeof datos === 'object' && !Array.isArray(datos) ? { ...(datos as Payload) } : {};
}

/** Faltan claves obligatorias o tienen otro tipo: el registro no se aplica (sección 2). */
export function payloadValido(entidad: EntidadSync, payload: Payload): boolean {
  return CAMPOS[entidad].every((campo) => !campo.valido || campo.valido(payload[campo.clave]));
}

/** Payload → valores locales (columnas, y `*_uuid` para las relaciones). */
export function parsearPayload(entidad: EntidadSync, payload: Payload): Record<string, unknown> {
  const fila: Record<string, unknown> = {};
  for (const campo of CAMPOS[entidad]) {
    fila[campo.clave] = campo.parsear(payload[campo.clave]);
  }
  return fila;
}

/**
 * Fila local → payload (regla 5). Parte del payload preservado y reescribe una
 * clave conocida sólo si el valor local difiere del que da parsear el
 * preservado (regla de no degradar). Sin preservado se escriben todas.
 */
export function serializarPayload(
  entidad: EntidadSync,
  fila: Record<string, unknown>,
  preservado: Payload | null,
): Payload {
  const salida: Payload = { ...(preservado ?? {}) };
  for (const campo of CAMPOS[entidad]) {
    const local = fila[campo.clave] ?? null;
    const anterior = preservado?.[campo.clave];
    if (
      !preservado ||
      (campo.valido && !campo.valido(anterior)) || // una obligatoria nunca puede faltar
      (campo.parsear(anterior) ?? null) !== local
    ) {
      salida[campo.clave] = campo.serializar(local);
    }
  }
  return salida;
}
