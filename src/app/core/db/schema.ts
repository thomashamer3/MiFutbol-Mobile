/**
 * PRAGMAs que se aplican SIEMPRE antes de crear tablas.
 *
 * El orden importa: `page_size` y `auto_vacuum` sólo tienen efecto en una base
 * vacía y quedan grabados en la cabecera del archivo al crear la primera tabla.
 * `journal_mode = WAL` debe ir después de fijar el tamaño de página. Si se
 * invierte el orden (como estaba antes) una base nueva puede quedar con el
 * page_size o el auto_vacuum por defecto y sólo se corregiría con un VACUUM.
 */
export const PRAGMAS = [
  'PRAGMA page_size = 4096;',
  'PRAGMA auto_vacuum = INCREMENTAL;',
  'PRAGMA journal_mode = WAL;',
  'PRAGMA synchronous = NORMAL;',
  'PRAGMA foreign_keys = ON;',
  'PRAGMA temp_store = MEMORY;',
  'PRAGMA cache_size = -8192;',
  'PRAGMA busy_timeout = 5000;',
] as const;

export const MIGRACION_1 = `
CREATE TABLE perfil (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  avatar_ruta TEXT DEFAULT '',
  posicion TEXT DEFAULT '',
  pie_habil TEXT DEFAULT '',
  altura_cm INTEGER,
  peso_kg REAL,
  password_salt TEXT DEFAULT '',
  password_hash TEXT DEFAULT '',
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE settings (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE cancha (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  telefono TEXT DEFAULT '',
  direccion TEXT DEFAULT '',
  localidad TEXT DEFAULT '',
  latitud REAL,
  longitud REAL,
  tipo_cancha TEXT DEFAULT '',
  superficie TEXT DEFAULT '',
  techada_estado TEXT DEFAULT 'NO SE',
  tiene_iluminacion INTEGER DEFAULT 0,
  horario_apertura_min INTEGER DEFAULT -1,
  horario_cierre_min INTEGER DEFAULT -1,
  precio_hora_dia_centavos INTEGER DEFAULT 0,
  precio_hora_noche_centavos INTEGER DEFAULT 0,
  tiene_vestuarios INTEGER DEFAULT 0,
  tiene_duchas INTEGER DEFAULT 0,
  tiene_buffet INTEGER DEFAULT 0,
  tiene_estacionamiento INTEGER DEFAULT 0,
  cantidad_canchas INTEGER DEFAULT 1,
  tiene_grabacion INTEGER DEFAULT 0,
  estado TEXT DEFAULT '',
  descripcion TEXT DEFAULT '',
  imagen_ruta TEXT DEFAULT '',
  activa INTEGER DEFAULT 1,
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE camiseta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  color_principal TEXT DEFAULT '',
  color_secundario TEXT DEFAULT '',
  marca TEXT DEFAULT '',
  modelo TEXT DEFAULT '',
  temporada TEXT DEFAULT '',
  estado_fisico TEXT DEFAULT '',
  fecha_compra TEXT DEFAULT '',
  costo_centavos INTEGER DEFAULT 0,
  observaciones TEXT DEFAULT '',
  proveedor TEXT DEFAULT '',
  fue_regalo INTEGER DEFAULT 0,
  regalo_de TEXT DEFAULT '',
  imagen_ruta TEXT DEFAULT '',
  predeterminada INTEGER DEFAULT 0,
  sorteada INTEGER DEFAULT 0,
  activa INTEGER DEFAULT 1,
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE UNIQUE INDEX idx_camiseta_predeterminada
  ON camiseta(predeterminada) WHERE predeterminada = 1 AND eliminado = 0;

CREATE TABLE botin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  marca TEXT DEFAULT '',
  modelo TEXT DEFAULT '',
  talla TEXT DEFAULT '',
  superficie TEXT DEFAULT '',
  estado_fisico TEXT DEFAULT '',
  fecha_compra TEXT DEFAULT '',
  costo_centavos INTEGER DEFAULT 0,
  imagen_ruta TEXT DEFAULT '',
  predeterminado INTEGER DEFAULT 0,
  sorteada INTEGER DEFAULT 0,
  activa INTEGER DEFAULT 1,
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE equipo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  tipo INTEGER NOT NULL,
  tipo_futbol INTEGER NOT NULL,
  imagen_ruta TEXT DEFAULT '',
  activa INTEGER DEFAULT 1,
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE partido (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  cancha_id INTEGER NOT NULL,
  camiseta_id INTEGER NOT NULL,
  botin_id INTEGER,
  equipo_id INTEGER,
  fecha_hora TEXT NOT NULL,
  goles INTEGER NOT NULL DEFAULT 0,
  asistencias INTEGER NOT NULL DEFAULT 0,
  resultado INTEGER DEFAULT 0 CHECK (resultado IN (0,1,2,3)),
  goles_equipo INTEGER DEFAULT -1,
  goles_rival INTEGER DEFAULT -1,
  diferencia_gol INTEGER DEFAULT 0,
  rendimiento_general INTEGER DEFAULT 0,
  cansancio INTEGER DEFAULT 0,
  estado_animo INTEGER DEFAULT 0,
  comentario_personal TEXT DEFAULT '',
  clima INTEGER DEFAULT 0,
  dia INTEGER DEFAULT 0,
  precio_centavos INTEGER DEFAULT 0,
  tipo_partido INTEGER NOT NULL DEFAULT 1 CHECK (tipo_partido IN (1,2,3)),
  rival_nombre TEXT DEFAULT '',
  tipo_rival TEXT DEFAULT '',
  posicion_jugada TEXT DEFAULT '',
  minutos_jugados INTEGER DEFAULT 0,
  intensidad INTEGER DEFAULT 0,
  esfuerzo_percibido INTEGER DEFAULT 0,
  condicion_cancha TEXT DEFAULT '',
  estado_cancha INTEGER DEFAULT 0,
  arbitraje TEXT DEFAULT '',
  arbitraje_score INTEGER DEFAULT 0,
  eventos_clave TEXT DEFAULT '',
  rating_tecnico INTEGER DEFAULT 0,
  rating_fisico INTEGER DEFAULT 0,
  rating_mental INTEGER DEFAULT 0,
  formato_partido TEXT DEFAULT '',
  tarjeta INTEGER DEFAULT 1,
  goles_en_contra INTEGER DEFAULT 0,
  dolor_fisico INTEGER DEFAULT 0,
  temperatura_c REAL,
  lo_mejor TEXT DEFAULT '',
  que_mejorar TEXT DEFAULT '',
  tags TEXT DEFAULT '',
  goles_detalle TEXT DEFAULT '',
  asistencias_detalle TEXT DEFAULT '',
  atajaste_todo_el_partido INTEGER DEFAULT 1,
  precip_mm REAL,
  wind_kmh REAL,
  weather_code INTEGER,
  apparent_temp_c REAL,
  clima_json TEXT DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'finalizado' CHECK (estado IN ('borrador','finalizado')),
  favorito INTEGER DEFAULT 0,
  origen TEXT NOT NULL DEFAULT 'local',
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL,
  FOREIGN KEY (cancha_id) REFERENCES cancha(id),
  FOREIGN KEY (camiseta_id) REFERENCES camiseta(id),
  FOREIGN KEY (botin_id) REFERENCES botin(id),
  FOREIGN KEY (equipo_id) REFERENCES equipo(id)
);

CREATE TABLE foto (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  entidad_tipo TEXT NOT NULL
    CHECK (entidad_tipo IN ('partido','camiseta','cancha','equipo','botin','lesion')),
  entidad_id INTEGER NOT NULL,
  ruta TEXT NOT NULL,
  thumb_ruta TEXT NOT NULL,
  ancho INTEGER NOT NULL,
  alto INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  creado_en TEXT NOT NULL
);

CREATE TABLE lesion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  tipo TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  fecha TEXT NOT NULL,
  camiseta_id INTEGER,
  partido_id INTEGER,
  estado TEXT DEFAULT 'Activa',
  recordatorio_id INTEGER,
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE financiamiento (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  fecha TEXT NOT NULL,
  tipo INTEGER NOT NULL,
  categoria INTEGER NOT NULL,
  descripcion TEXT NOT NULL,
  monto_centavos INTEGER NOT NULL,
  item_especifico TEXT,
  partido_id INTEGER,
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE UNIQUE INDEX idx_financiamiento_partido
  ON financiamiento(partido_id)
  WHERE partido_id IS NOT NULL AND tipo = 1 AND eliminado = 0;

CREATE TABLE recordatorio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  titulo TEXT NOT NULL,
  descripcion TEXT DEFAULT '',
  fecha_hora TEXT NOT NULL,
  tematica TEXT DEFAULT '',
  recurrente TEXT DEFAULT '',
  completado INTEGER DEFAULT 0,
  notificacion_id TEXT DEFAULT '',
  eliminado INTEGER DEFAULT 0,
  eliminado_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE stats_cache (
  clave TEXT PRIMARY KEY,
  valor_json TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE sync_config (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE sync_dirty (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partido_id INTEGER,
  uuid TEXT NOT NULL,
  operacion TEXT NOT NULL CHECK (operacion IN ('upsert','delete')),
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','error','conflicto','hecho')),
  intentos INTEGER NOT NULL DEFAULT 0,
  siguiente_intento_en TEXT,
  ultimo_error TEXT DEFAULT '',
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE INDEX idx_sync_pendientes ON sync_dirty(estado, id);
CREATE UNIQUE INDEX idx_sync_uuid_operacion ON sync_dirty(uuid, operacion, estado);

CREATE INDEX idx_partido_vigente_fecha
  ON partido(fecha_hora DESC) WHERE eliminado = 0;

CREATE INDEX idx_partido_camiseta ON partido(camiseta_id, fecha_hora DESC);
CREATE INDEX idx_partido_cancha   ON partido(cancha_id, fecha_hora DESC);
CREATE INDEX idx_partido_equipo   ON partido(equipo_id, fecha_hora DESC);
CREATE INDEX idx_partido_favorito ON partido(favorito) WHERE favorito = 1 AND eliminado = 0;
CREATE INDEX idx_partido_borrador ON partido(estado) WHERE estado = 'borrador';

CREATE INDEX idx_camiseta_vigente ON camiseta(nombre COLLATE NOCASE) WHERE eliminado = 0;
CREATE INDEX idx_cancha_vigente   ON cancha(nombre COLLATE NOCASE)   WHERE eliminado = 0;
CREATE INDEX idx_lesion_fecha     ON lesion(fecha DESC) WHERE eliminado = 0;
`;

/**
 * Reindexa la búsqueda sólo si cambió una columna indexada (antes corría en
 * CUALQUIER update de partido, p. ej. marcar favorito o borrar a la papelera).
 */
const TRIGGER_FTS_AU = `CREATE TRIGGER partido_fts_au
AFTER UPDATE OF rival_nombre, comentario_personal, tags, eventos_clave, lo_mejor, que_mejorar
ON partido BEGIN
  INSERT INTO partido_fts(partido_fts, rowid, rival_nombre, comentario_personal,
                          tags, eventos_clave, lo_mejor, que_mejorar)
  VALUES ('delete', old.id, old.rival_nombre, old.comentario_personal, old.tags,
          old.eventos_clave, old.lo_mejor, old.que_mejorar);
  INSERT INTO partido_fts(rowid, rival_nombre, comentario_personal, tags,
                          eventos_clave, lo_mejor, que_mejorar)
  VALUES (new.id, new.rival_nombre, new.comentario_personal, new.tags,
          new.eventos_clave, new.lo_mejor, new.que_mejorar);
END;`;

/**
 * Sentencias FTS5 por separado.
 *
 * IMPORTANTE (Android/SQLCipher): el plugin parte las cadenas largas con
 * `execute()` por `";\n"` y no entiende triggers con más de una sentencia en
 * el cuerpo (el trigger AFTER UPDATE deja "incomplete input"). Por eso la
 * creación va con `executeSet()`, que ejecuta cada entrada tal cual.
 */
export const BUSQUEDA_FTS_SENTENCIAS: readonly string[] = [
  `CREATE VIRTUAL TABLE partido_fts USING fts5(
  rival_nombre,
  comentario_personal,
  tags,
  eventos_clave,
  lo_mejor,
  que_mejorar,
  content='partido',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);`,
  `CREATE TRIGGER partido_fts_ai AFTER INSERT ON partido BEGIN
  INSERT INTO partido_fts(rowid, rival_nombre, comentario_personal, tags,
                          eventos_clave, lo_mejor, que_mejorar)
  VALUES (new.id, new.rival_nombre, new.comentario_personal, new.tags,
          new.eventos_clave, new.lo_mejor, new.que_mejorar);
END;`,
  `CREATE TRIGGER partido_fts_ad AFTER DELETE ON partido BEGIN
  INSERT INTO partido_fts(partido_fts, rowid, rival_nombre, comentario_personal,
                          tags, eventos_clave, lo_mejor, que_mejorar)
  VALUES ('delete', old.id, old.rival_nombre, old.comentario_personal, old.tags,
          old.eventos_clave, old.lo_mejor, old.que_mejorar);
END;`,
  TRIGGER_FTS_AU,
];

/** Vista legible del conjunto (tests y documentación). */
export const CREAR_BUSQUEDA_FTS = BUSQUEDA_FTS_SENTENCIAS.join('\n');

/**
 * Reconstruye el índice FTS5 a partir de la tabla `partido`.
 *
 * La tabla FTS usa `content='partido'` (external content), así que al crearla
 * sobre una base que YA tiene partidos el índice arranca vacío hasta que se
 * ejecuta este `rebuild`. Sin esto la búsqueda no encontraría datos viejos.
 */
export const REBUILD_BUSQUEDA_FTS =
  "INSERT INTO partido_fts(partido_fts) VALUES('rebuild');";

/**
 * Índices complementarios idempotentes (se aplican después de las migraciones
 * hasta que todos se crean una vez; lo recuerda la clave `indices_esquema` de
 * settings, ver DatabaseService). Se mantienen fuera de `user_version` para que una base ya
 * migrada a V3 los reciba sin subir de versión de esquema (el formato de backup
 * versiona el esquema por separado) y para que sean seguros si una base quedó a
 * medio migrar. Todos son `CREATE INDEX IF NOT EXISTS`: no destruyen datos.
 *
 * Justificación:
 * - idx_partido_estado_fecha: cubre el listado principal y la racha
 *   (WHERE eliminado=0 AND estado='finalizado' ORDER BY fecha_hora DESC, id DESC).
 * - idx_partido_papelera: cubre la papelera ordenada por eliminado_en DESC.
 * - idx_financiamiento_fecha: listado de movimientos y resumenMes (fecha LIKE 'YYYY-MM%').
 * - idx_financiamiento_papelera: papelera de finanzas ordenada por eliminado_en.
 * - idx_foto_entidad_fecha: listar fotos por entidad con ORDER BY creado_en.
 * - idx_recordatorio_pendiente: recordatorios sin completar ordenados por fecha.
 */
export const INDICES_ESQUEMA = [
  'CREATE INDEX IF NOT EXISTS idx_partido_estado_fecha ON partido(estado, fecha_hora DESC, id DESC) WHERE eliminado = 0;',
  'CREATE INDEX IF NOT EXISTS idx_partido_papelera ON partido(eliminado_en DESC) WHERE eliminado = 1;',
  'CREATE INDEX IF NOT EXISTS idx_financiamiento_fecha ON financiamiento(fecha DESC, id DESC) WHERE eliminado = 0;',
  'CREATE INDEX IF NOT EXISTS idx_financiamiento_papelera ON financiamiento(eliminado_en DESC) WHERE eliminado = 1;',
  'CREATE INDEX IF NOT EXISTS idx_foto_entidad_fecha ON foto(entidad_tipo, entidad_id, creado_en);',
  'CREATE INDEX IF NOT EXISTS idx_recordatorio_pendiente ON recordatorio(fecha_hora, id) WHERE eliminado = 0 AND completado = 0;',
] as const;

export const TABLAS_MIGRACION_1 = [
  'perfil',
  'settings',
  'cancha',
  'camiseta',
  'botin',
  'equipo',
  'partido',
  'foto',
  'lesion',
  'financiamiento',
  'recordatorio',
  'stats_cache',
  'sync_config',
  'sync_dirty',
] as const;

export const TABLAS_SYNC = {
  config: 'sync_config',
  pendientes: 'sync_dirty',
} as const;

export const VERSION_ESQUEMA_1 = 1;
export const VERSION_ESQUEMA_2 = 2;
export const VERSION_ESQUEMA_3 = 3;

export const MIGRACION_2 = `
CREATE TABLE sync_conflictos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL,
  partido_id INTEGER,
  remoto_json TEXT NOT NULL,
  local_json TEXT NOT NULL,
  creado_en TEXT NOT NULL
);

CREATE UNIQUE INDEX idx_sync_conflicto_uuid ON sync_conflictos(uuid);
`;

export const MARCAR_VERSION_2 = 'PRAGMA user_version = 2;';

export const TABLAS_MIGRACION_2 = ['sync_conflictos'] as const;

export const TABLAS_MIGRACION_3 = ['presupuesto'] as const;

export const MIGRACION_3 = `
CREATE TABLE presupuesto (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT UNIQUE NOT NULL,
  mes TEXT NOT NULL UNIQUE,
  monto_centavos INTEGER NOT NULL DEFAULT 0 CHECK (monto_centavos >= 0),
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);
`;

export const MARCAR_VERSION_3 = 'PRAGMA user_version = 3;';

export const MARCAR_VERSION_1 = 'PRAGMA user_version = 1;';

export const VERSION_ESQUEMA_4 = 4;

/**
 * V4: sólo índices/limpieza (sin tablas nuevas), idempotente. Va por
 * `executeSet()` en una transacción junto con MARCAR_VERSION_4.
 * - Borra índices redundantes: idx_partido_uuid (= UNIQUE uuid),
 *   idx_foto_entidad (prefijo de idx_foto_entidad_fecha), idx_presupuesto_mes
 *   (= UNIQUE mes) e idx_recordatorio_fecha (ninguna consulta filtra
 *   completado = 0 sin eliminado = 0: la cubre idx_recordatorio_pendiente).
 * - Nombre de camiseta/cancha con NOCASE: los listados ordenan con
 *   `ORDER BY nombre COLLATE NOCASE`.
 * - Limpia filas 'hecho' de sync_dirty (ahora se borran al confirmarse).
 */
export const MIGRACION_4: readonly string[] = [
  'DROP INDEX IF EXISTS idx_partido_uuid;',
  'DROP INDEX IF EXISTS idx_foto_entidad;',
  'DROP INDEX IF EXISTS idx_presupuesto_mes;',
  'DROP INDEX IF EXISTS idx_recordatorio_fecha;',
  'DROP INDEX IF EXISTS idx_camiseta_vigente;',
  'CREATE INDEX idx_camiseta_vigente ON camiseta(nombre COLLATE NOCASE) WHERE eliminado = 0;',
  'DROP INDEX IF EXISTS idx_cancha_vigente;',
  'CREATE INDEX idx_cancha_vigente ON cancha(nombre COLLATE NOCASE) WHERE eliminado = 0;',
  "DELETE FROM sync_dirty WHERE estado = 'hecho';",
];

/** Parte de V4 que sólo aplica si ya existe la tabla FTS (nativo con FTS5). */
export const MIGRACION_4_FTS: readonly string[] = [
  'DROP TRIGGER IF EXISTS partido_fts_au;',
  TRIGGER_FTS_AU,
];

export const MARCAR_VERSION_4 = 'PRAGMA user_version = 4;';


export const VERSION_ESQUEMA_5 = 5;

/**
 * `fecha_hora` del partido en hora de pared local "YYYY-MM-DDTHH:MM" (contrato
 * de sync v2, regla 3). Antes se guardaba en UTC con Z y, según el origen, con
 * segundos o espacio: lo que trae zona pasa a hora local ('localtime' usa la
 * zona del dispositivo) y lo demás se recorta. Idempotente; también se aplica
 * después de restaurar un backup viejo.
 */
export const NORMALIZAR_FECHA_HORA = `UPDATE partido SET fecha_hora = CASE
  WHEN fecha_hora GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' THEN fecha_hora || 'T00:00'
  WHEN fecha_hora GLOB '*[Zz]' OR fecha_hora GLOB '*[-+][0-9][0-9]:[0-9][0-9]'
    THEN COALESCE(strftime('%Y-%m-%dT%H:%M', fecha_hora, 'localtime'), fecha_hora)
  ELSE replace(substr(fecha_hora, 1, 16), ' ', 'T')
END
WHERE fecha_hora NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]';`;

/**
 * V5: sync v2 (`MiFutbolServidor/CONTRATO_SYNC.md`). Va por `executeSet()` en
 * una transacción junto con MARCAR_VERSION_5.
 * - `sync_base` (último `updated_at_client` acordado con el servidor) y
 *   `sync_payload` (último payload, para preservar claves desconocidas) en las
 *   4 tablas que se sincronizan.
 * - `sync_conflictos.entidad`: los conflictos ya no son sólo de partidos.
 * - `fecha_hora` local.
 * - El servidor v2 arranca vacío: se descartan conflictos y cursores v1 y se
 *   encolan los partidos finalizados (cancha/camiseta/botín quedan pendientes
 *   solos porque su `sync_base` es NULL). Los borradores no se suben.
 */
export const MIGRACION_5: readonly string[] = [
  ...['cancha', 'camiseta', 'botin', 'partido'].flatMap((tabla) => [
    `ALTER TABLE ${tabla} ADD COLUMN sync_base TEXT;`,
    `ALTER TABLE ${tabla} ADD COLUMN sync_payload TEXT;`,
  ]),
  "ALTER TABLE sync_conflictos ADD COLUMN entidad TEXT NOT NULL DEFAULT 'partido';",
  NORMALIZAR_FECHA_HORA,
  'DELETE FROM sync_conflictos;',
  "UPDATE OR REPLACE sync_dirty SET estado = 'pendiente' WHERE estado = 'conflicto';",
  "DELETE FROM sync_dirty WHERE uuid IN (SELECT uuid FROM partido WHERE estado = 'borrador');",
  `INSERT INTO sync_dirty (partido_id, uuid, operacion, estado, creado_en, actualizado_en)
   SELECT id, uuid, 'upsert', 'pendiente', actualizado_en, actualizado_en FROM partido
   WHERE eliminado = 0 AND estado = 'finalizado' AND uuid NOT IN (SELECT uuid FROM sync_dirty);`,
  "DELETE FROM settings WHERE clave LIKE 'sync_cursor%' OR clave = 'sync_ultima';",
];

export const MARCAR_VERSION_5 = 'PRAGMA user_version = 5;';
