export type ResultadoPartido = 0 | 1 | 2 | 3;
export type TipoPartido = 1 | 2 | 3;
export type EstadoPartido = 'borrador' | 'finalizado';
export type OrigenPartido = 'local' | 'sync' | 'import';
export type EntidadFoto = 'partido' | 'camiseta' | 'cancha' | 'equipo' | 'botin' | 'lesion';

export interface Cancha {
  id: number;
  uuid: string;
  nombre: string;
  telefono: string;
  direccion: string;
  localidad: string;
  latitud: number | null;
  longitud: number | null;
  tipoCancha: string;
  superficie: string;
  techadaEstado: string;
  tieneIluminacion: boolean;
  horarioAperturaMin: number;
  horarioCierreMin: number;
  precioHoraDiaCentavos: number;
  precioHoraNocheCentavos: number;
  tieneVestuarios: boolean;
  tieneDuchas: boolean;
  tieneBuffet: boolean;
  tieneEstacionamiento: boolean;
  cantidadCanchas: number;
  tieneGrabacion: boolean;
  estado: string;
  descripcion: string;
  imagenRuta: string;
  activa: boolean;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosCancha = Partial<
  Omit<Cancha, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevaCancha = CambiosCancha & { nombre: string };

export interface Camiseta {
  id: number;
  uuid: string;
  nombre: string;
  colorPrincipal: string;
  colorSecundario: string;
  marca: string;
  modelo: string;
  temporada: string;
  estadoFisico: string;
  fechaCompra: string;
  costoCentavos: number;
  observaciones: string;
  proveedor: string;
  fueRegalo: boolean;
  regaloDe: string;
  imagenRuta: string;
  predeterminada: boolean;
  sorteada: boolean;
  activa: boolean;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosCamiseta = Partial<
  Omit<Camiseta, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevaCamiseta = CambiosCamiseta & { nombre: string };

export interface Equipo {
  id: number;
  uuid: string;
  nombre: string;
  tipo: 1 | 2;
  tipoFutbol: 5 | 7 | 8 | 11;
  imagenRuta: string;
  activa: boolean;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosEquipo = Partial<
  Omit<Equipo, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevoEquipo = CambiosEquipo & {
  nombre: string;
  tipo: 1 | 2;
  tipoFutbol: 5 | 7 | 8 | 11;
};

export interface Partido {
  id: number;
  uuid: string;
  canchaId: number;
  camisetaId: number;
  botinId: number | null;
  equipoId: number | null;
  fechaHora: string;
  goles: number;
  asistencias: number;
  resultado: ResultadoPartido;
  golesEquipo: number;
  golesRival: number;
  diferenciaGol: number;
  rendimientoGeneral: number;
  cansancio: number;
  estadoAnimo: number;
  comentarioPersonal: string;
  clima: number;
  dia: number;
  precioCentavos: number;
  tipoPartido: TipoPartido;
  rivalNombre: string;
  tipoRival: string;
  posicionJugada: string;
  minutosJugados: number;
  intensidad: number;
  esfuerzoPercibido: number;
  condicionCancha: string;
  estadoCancha: number;
  arbitraje: string;
  arbitrajeScore: number;
  eventosClave: string;
  ratingTecnico: number;
  ratingFisico: number;
  ratingMental: number;
  formatoPartido: string;
  tarjeta: number;
  golesEnContra: number;
  dolorFisico: number;
  temperaturaC: number | null;
  loMejor: string;
  queMejorar: string;
  tags: string;
  golesDetalle: string;
  asistenciasDetalle: string;
  atajasteTodoElPartido: boolean;
  precipMm: number | null;
  windKmh: number | null;
  weatherCode: number | null;
  apparentTempC: number | null;
  climaJson: string;
  estado: EstadoPartido;
  favorito: boolean;
  origen: OrigenPartido;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosPartido = Partial<
  Omit<Partido, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevoPartido = CambiosPartido & {
  canchaId: number;
  camisetaId: number;
  fechaHora: string;
  goles: number;
  asistencias: number;
  resultado: ResultadoPartido;
  tipoPartido: TipoPartido;
};

export interface Foto {
  id: number;
  uuid: string;
  entidadTipo: EntidadFoto;
  entidadId: number;
  ruta: string;
  thumbRuta: string;
  ancho: number;
  alto: number;
  bytes: number;
  creadoEn: string;
}

export type NuevaFoto = Omit<Foto, 'id' | 'creadoEn'>;

export interface Botin {
  id: number;
  uuid: string;
  nombre: string;
  marca: string;
  modelo: string;
  talla: string;
  superficie: string;
  estadoFisico: string;
  fechaCompra: string;
  costoCentavos: number;
  imagenRuta: string;
  predeterminado: boolean;
  sorteada: boolean;
  activa: boolean;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosBotin = Partial<
  Omit<Botin, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevoBotin = CambiosBotin & { nombre: string };

export interface Lesion {
  id: number;
  uuid: string;
  tipo: string;
  descripcion: string;
  fecha: string;
  camisetaId: number | null;
  partidoId: number | null;
  estado: string;
  recordatorioId: number | null;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosLesion = Partial<
  Omit<Lesion, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevaLesion = CambiosLesion & { tipo: string; descripcion: string; fecha: string };

export interface Financiamiento {
  id: number;
  uuid: string;
  fecha: string;
  tipo: 1 | 2;
  categoria: number;
  descripcion: string;
  montoCentavos: number;
  itemEspecifico: string | null;
  partidoId: number | null;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosFinanciamiento = Partial<
  Omit<Financiamiento, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevoFinanciamiento = CambiosFinanciamiento & {
  fecha: string;
  tipo: 1 | 2;
  categoria: number;
  descripcion: string;
  montoCentavos: number;
};

export interface Recordatorio {
  id: number;
  uuid: string;
  titulo: string;
  descripcion: string;
  fechaHora: string;
  tematica: string;
  recurrente: string;
  completado: boolean;
  notificacionId: string;
  eliminado: boolean;
  eliminadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosRecordatorio = Partial<
  Omit<Recordatorio, 'id' | 'uuid' | 'eliminado' | 'eliminadoEn' | 'creadoEn' | 'actualizadoEn'>
>;
export type NuevoRecordatorio = CambiosRecordatorio & { titulo: string; fechaHora: string };

export interface Perfil {
  id: number;
  uuid: string;
  nombre: string;
  avatarRuta: string;
  posicion: string;
  pieHabil: string;
  alturaCm: number | null;
  pesoKg: number | null;
  passwordSalt: string;
  passwordHash: string;
  creadoEn: string;
  actualizadoEn: string;
}

export type CambiosPerfil = Partial<
  Omit<
    Perfil,
    'id' | 'uuid' | 'passwordSalt' | 'passwordHash' | 'creadoEn' | 'actualizadoEn'
  >
>;

export interface PartidoConRelaciones extends Partido {
  canchaNombre: string;
  camisetaNombre: string;
  equipoNombre: string | null;
  botinNombre: string | null;
}

export interface ResumenInicio {
  partidos: number;
  goles: number;
  asistencias: number;
  victorias: number;
  porcentajeVictorias: number;
  promedioGolesAsistencias: number;
}
