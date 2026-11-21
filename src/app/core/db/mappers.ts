import {
  Botin,
  Camiseta,
  Cancha,
  Equipo,
  EstadoPartido,
  Financiamiento,
  Foto,
  Lesion,
  OrigenPartido,
  Partido,
  PartidoConRelaciones,
  Perfil,
  Recordatorio,
  ResultadoPartido,
  TipoPartido,
} from '../../shared/models/entidades';

export type Fila = Record<string, unknown>;

export function texto(fila: Fila, clave: string): string {
  const valor = fila[clave];
  if (typeof valor === 'string') {
    return valor;
  }
  return valor === null || valor === undefined ? '' : String(valor);
}

export function textoNulo(fila: Fila, clave: string): string | null {
  const valor = fila[clave];
  return valor === null || valor === undefined ? null : String(valor);
}

export function numero(fila: Fila, clave: string, porDefecto = 0): number {
  const valor = fila[clave];
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    return valor;
  }
  if (typeof valor === 'string' && valor.trim() !== '') {
    const convertido = Number(valor);
    return Number.isFinite(convertido) ? convertido : porDefecto;
  }
  return porDefecto;
}

export function numeroNulo(fila: Fila, clave: string): number | null {
  const valor = fila[clave];
  if (valor === null || valor === undefined || valor === '') {
    return null;
  }
  const convertido = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(convertido) ? convertido : null;
}

export function booleano(fila: Fila, clave: string): boolean {
  return numero(fila, clave) === 1;
}

function resultadoPartido(fila: Fila, clave: string): ResultadoPartido {
  const valor = numero(fila, clave);
  return valor === 1 || valor === 2 || valor === 3 ? valor : 0;
}

function tipoPartido(fila: Fila, clave: string): TipoPartido {
  const valor = numero(fila, clave, 1);
  return valor === 2 || valor === 3 ? valor : 1;
}

function estadoPartido(fila: Fila, clave: string): EstadoPartido {
  return texto(fila, clave) === 'borrador' ? 'borrador' : 'finalizado';
}

function origenPartido(fila: Fila, clave: string): OrigenPartido {
  const valor = texto(fila, clave);
  return valor === 'sync' || valor === 'import' ? valor : 'local';
}

export function mapCancha(fila: Fila): Cancha {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    nombre: texto(fila, 'nombre'),
    telefono: texto(fila, 'telefono'),
    direccion: texto(fila, 'direccion'),
    localidad: texto(fila, 'localidad'),
    latitud: numeroNulo(fila, 'latitud'),
    longitud: numeroNulo(fila, 'longitud'),
    tipoCancha: texto(fila, 'tipo_cancha'),
    superficie: texto(fila, 'superficie'),
    techadaEstado: texto(fila, 'techada_estado'),
    tieneIluminacion: booleano(fila, 'tiene_iluminacion'),
    horarioAperturaMin: numero(fila, 'horario_apertura_min', -1),
    horarioCierreMin: numero(fila, 'horario_cierre_min', -1),
    precioHoraDiaCentavos: numero(fila, 'precio_hora_dia_centavos'),
    precioHoraNocheCentavos: numero(fila, 'precio_hora_noche_centavos'),
    tieneVestuarios: booleano(fila, 'tiene_vestuarios'),
    tieneDuchas: booleano(fila, 'tiene_duchas'),
    tieneBuffet: booleano(fila, 'tiene_buffet'),
    tieneEstacionamiento: booleano(fila, 'tiene_estacionamiento'),
    cantidadCanchas: numero(fila, 'cantidad_canchas', 1),
    tieneGrabacion: booleano(fila, 'tiene_grabacion'),
    estado: texto(fila, 'estado'),
    descripcion: texto(fila, 'descripcion'),
    imagenRuta: texto(fila, 'imagen_ruta'),
    activa: booleano(fila, 'activa'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapCamiseta(fila: Fila): Camiseta {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    nombre: texto(fila, 'nombre'),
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
    fueRegalo: booleano(fila, 'fue_regalo'),
    regaloDe: texto(fila, 'regalo_de'),
    imagenRuta: texto(fila, 'imagen_ruta'),
    predeterminada: booleano(fila, 'predeterminada'),
    sorteada: booleano(fila, 'sorteada'),
    activa: booleano(fila, 'activa'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapEquipo(fila: Fila): Equipo {
  const tipo = numero(fila, 'tipo', 1);
  const tipoFutbol = numero(fila, 'tipo_futbol', 5);

  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    nombre: texto(fila, 'nombre'),
    tipo: tipo === 2 ? 2 : 1,
    tipoFutbol: tipoFutbol === 7 || tipoFutbol === 8 || tipoFutbol === 11 ? tipoFutbol : 5,
    imagenRuta: texto(fila, 'imagen_ruta'),
    activa: booleano(fila, 'activa'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapPartido(fila: Fila): Partido {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    canchaId: numero(fila, 'cancha_id'),
    camisetaId: numero(fila, 'camiseta_id'),
    botinId: numeroNulo(fila, 'botin_id'),
    equipoId: numeroNulo(fila, 'equipo_id'),
    fechaHora: texto(fila, 'fecha_hora'),
    goles: numero(fila, 'goles'),
    asistencias: numero(fila, 'asistencias'),
    resultado: resultadoPartido(fila, 'resultado'),
    golesEquipo: numero(fila, 'goles_equipo', -1),
    golesRival: numero(fila, 'goles_rival', -1),
    diferenciaGol: numero(fila, 'diferencia_gol'),
    rendimientoGeneral: numero(fila, 'rendimiento_general'),
    cansancio: numero(fila, 'cansancio'),
    estadoAnimo: numero(fila, 'estado_animo'),
    comentarioPersonal: texto(fila, 'comentario_personal'),
    clima: numero(fila, 'clima'),
    dia: numero(fila, 'dia'),
    precioCentavos: numero(fila, 'precio_centavos'),
    tipoPartido: tipoPartido(fila, 'tipo_partido'),
    rivalNombre: texto(fila, 'rival_nombre'),
    tipoRival: texto(fila, 'tipo_rival'),
    posicionJugada: texto(fila, 'posicion_jugada'),
    minutosJugados: numero(fila, 'minutos_jugados'),
    intensidad: numero(fila, 'intensidad'),
    esfuerzoPercibido: numero(fila, 'esfuerzo_percibido'),
    condicionCancha: texto(fila, 'condicion_cancha'),
    estadoCancha: numero(fila, 'estado_cancha'),
    arbitraje: texto(fila, 'arbitraje'),
    arbitrajeScore: numero(fila, 'arbitraje_score'),
    eventosClave: texto(fila, 'eventos_clave'),
    ratingTecnico: numero(fila, 'rating_tecnico'),
    ratingFisico: numero(fila, 'rating_fisico'),
    ratingMental: numero(fila, 'rating_mental'),
    formatoPartido: texto(fila, 'formato_partido'),
    tarjeta: numero(fila, 'tarjeta', 1),
    golesEnContra: numero(fila, 'goles_en_contra'),
    dolorFisico: numero(fila, 'dolor_fisico'),
    temperaturaC: numeroNulo(fila, 'temperatura_c'),
    loMejor: texto(fila, 'lo_mejor'),
    queMejorar: texto(fila, 'que_mejorar'),
    tags: texto(fila, 'tags'),
    golesDetalle: texto(fila, 'goles_detalle'),
    asistenciasDetalle: texto(fila, 'asistencias_detalle'),
    atajasteTodoElPartido: booleano(fila, 'atajaste_todo_el_partido'),
    precipMm: numeroNulo(fila, 'precip_mm'),
    windKmh: numeroNulo(fila, 'wind_kmh'),
    weatherCode: numeroNulo(fila, 'weather_code'),
    apparentTempC: numeroNulo(fila, 'apparent_temp_c'),
    climaJson: texto(fila, 'clima_json'),
    estado: estadoPartido(fila, 'estado'),
    favorito: booleano(fila, 'favorito'),
    origen: origenPartido(fila, 'origen'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapPartidoConRelaciones(fila: Fila): PartidoConRelaciones {
  return {
    ...mapPartido(fila),
    canchaNombre: texto(fila, 'cancha_nombre'),
    camisetaNombre: texto(fila, 'camiseta_nombre'),
    equipoNombre: textoNulo(fila, 'equipo_nombre'),
    botinNombre: textoNulo(fila, 'botin_nombre'),
  };
}

export function mapFoto(fila: Fila): Foto {
  const entidad = texto(fila, 'entidad_tipo');
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    entidadTipo:
      entidad === 'camiseta' ||
      entidad === 'cancha' ||
      entidad === 'equipo' ||
      entidad === 'botin' ||
      entidad === 'lesion'
        ? entidad
        : 'partido',
    entidadId: numero(fila, 'entidad_id'),
    ruta: texto(fila, 'ruta'),
    thumbRuta: texto(fila, 'thumb_ruta'),
    ancho: numero(fila, 'ancho'),
    alto: numero(fila, 'alto'),
    bytes: numero(fila, 'bytes'),
    creadoEn: texto(fila, 'creado_en'),
  };
}

export function mapPerfil(fila: Fila): Perfil {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    nombre: texto(fila, 'nombre'),
    avatarRuta: texto(fila, 'avatar_ruta'),
    posicion: texto(fila, 'posicion'),
    pieHabil: texto(fila, 'pie_habil'),
    alturaCm: numeroNulo(fila, 'altura_cm'),
    pesoKg: numeroNulo(fila, 'peso_kg'),
    passwordSalt: texto(fila, 'password_salt'),
    passwordHash: texto(fila, 'password_hash'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapBotin(fila: Fila): Botin {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    nombre: texto(fila, 'nombre'),
    marca: texto(fila, 'marca'),
    modelo: texto(fila, 'modelo'),
    talla: texto(fila, 'talla'),
    superficie: texto(fila, 'superficie'),
    estadoFisico: texto(fila, 'estado_fisico'),
    fechaCompra: texto(fila, 'fecha_compra'),
    costoCentavos: numero(fila, 'costo_centavos'),
    imagenRuta: texto(fila, 'imagen_ruta'),
    predeterminado: booleano(fila, 'predeterminado'),
    sorteada: booleano(fila, 'sorteada'),
    activa: booleano(fila, 'activa'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapLesion(fila: Fila): Lesion {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    tipo: texto(fila, 'tipo'),
    descripcion: texto(fila, 'descripcion'),
    fecha: texto(fila, 'fecha'),
    camisetaId: numeroNulo(fila, 'camiseta_id'),
    partidoId: numeroNulo(fila, 'partido_id'),
    estado: texto(fila, 'estado'),
    recordatorioId: numeroNulo(fila, 'recordatorio_id'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapFinanciamiento(fila: Fila): Financiamiento {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    fecha: texto(fila, 'fecha'),
    tipo: numero(fila, 'tipo', 1) === 2 ? 2 : 1,
    categoria: numero(fila, 'categoria'),
    descripcion: texto(fila, 'descripcion'),
    montoCentavos: numero(fila, 'monto_centavos'),
    itemEspecifico: textoNulo(fila, 'item_especifico'),
    partidoId: numeroNulo(fila, 'partido_id'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}

export function mapRecordatorio(fila: Fila): Recordatorio {
  return {
    id: numero(fila, 'id'),
    uuid: texto(fila, 'uuid'),
    titulo: texto(fila, 'titulo'),
    descripcion: texto(fila, 'descripcion'),
    fechaHora: texto(fila, 'fecha_hora'),
    tematica: texto(fila, 'tematica'),
    recurrente: texto(fila, 'recurrente'),
    completado: booleano(fila, 'completado'),
    notificacionId: texto(fila, 'notificacion_id'),
    eliminado: booleano(fila, 'eliminado'),
    eliminadoEn: textoNulo(fila, 'eliminado_en'),
    creadoEn: texto(fila, 'creado_en'),
    actualizadoEn: texto(fila, 'actualizado_en'),
  };
}