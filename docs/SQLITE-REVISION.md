# Revisión SQLite — MiFutbolMobile

Fecha: 2026-10-21 · Alcance: `src/app/core/db/**` (schema, DatabaseService, repositories) · App: Ionic 9 + Angular 22 + Capacitor 8 · plugin `@capacitor-community/sqlite` 8.1.1.

Este documento cubre el diagnóstico del arranque en Android (pantalla sin UI por base de datos que no abre), el endurecimiento de `DatabaseService`, las migraciones, PRAGMAs, FTS5, índices, performance de consultas y el checklist de verificación en dispositivo.

---

## 1. Resumen ejecutivo

| Ítem | Antes | Después |
| --- | --- | --- |
| `inicializar()` | Podía quedar colgada para siempre (sin timeout) y devolvía una promesa ya resuelta tras fallar, sin forma de reintentar | Memoizada, **nunca rechaza ni cuelga**: timeout duro de 12 s → estado `error`, `reintentar()` para recuperar |
| Errores | Silenciados (3 `catch {}` sin log) | `console.error` con la causa real + `diagnostics.marcar('db-error')` |
| PRAGMAs | `page_size`/`auto_vacuum` después de WAL (podían no aplicarse en una base nueva) | `page_size` → `auto_vacuum` → WAL → resto, antes de crear tablas |
| Migraciones | CREATE TABLE y `user_version` en llamadas separadas; un fallo intermedio dejaba la base inutilizable | Migración + versión en **una transacción** y recuperación idempotente si ya existen las tablas |
| FTS5 | Se creaba pero nunca se usaba ni se reconstruía (datos viejos no aparecían) | `rebuild` al crear/actualizar + búsqueda `MATCH` cuando está disponible, con fallback LIKE |
| Índices | Faltaban para ORDER BY/filtros reales (partido, financiamiento, foto, recordatorio) | 6 índices idempotentes nuevos + justificación (ver §7) |
| Transacciones | Anidar una transacción rompía; el rollback podía enmascarar el error original | Anidamiento seguro + rollback protegido |
| Tests | Sin cobertura de apertura real ni de timeout | +22 tests: `database.service.spec.ts` (9), `migraciones.spec.ts` (7, ejecuta SQLite real), `partido.repository.spec.ts` (6) |

`npm run test:ci`: **65 tests verdes** (17 archivos), incluidos los 22 nuevos de esta revisión: `database.service.spec.ts` (9), `migraciones.spec.ts` (7) y `partido.repository.spec.ts` (6). Base previa: 37 tests + 6 de `guards.spec.ts` del Lead. `npm run build`: verde (initial 1.49 MB, `jeep-sqlite` lazy 297.78 kB).

---

## 2. Cómo se crea la base: Android vs web

Punto único de entrada: `DatabaseService` (`src/app/core/db/database.service.ts`).

```
inicializar()
  └─ abrirConLimite()                 ← timeout 12 s + generación de intento
       └─ abrir()
            ├─ nativo ? prepararClave() : inicializarWeb()
            ├─ sqlite.createConnection('mifutbolmobile', nativo, nativo?'secret':'no-encryption', 0, false)
            ├─ conexion.open()
            ├─ aplicarPragmas()        ← PRAGMAS (schema.ts)
            ├─ migrar()                ← user_version 0→1→2→3 (+ recuperación)
            ├─ aplicarIndices()        ← INDICES_ESQUEMA (CREATE INDEX IF NOT EXISTS)
            ├─ configurarBusqueda()    ← FTS5 sólo nativo + rebuild
            └─ estado = 'abierta' | 'error' | 'no-disponible'
```

### Android (nativo)

1. `Capacitor.isNativePlatform() === true`.
2. `prepararClave()`: `isSecretStored()`; si no hay clave, `setEncryptionSecret(generarClave())` con **32 bytes aleatorios** (`crypto.getRandomValues`) codificados en base64 (`btoa`).
3. `createConnection(name, encrypted=true, mode='secret', version=0, readonly=false)`.
4. `androidIsEncryption: true` en `capacitor.config.ts` (ya compilado en `android/app/src/main/assets/capacitor.config.json`).
5. La base vive en el almacenamiento privado de la app (SQLCipher). El archivo físico y su WAL quedan cifrados.

### Web (`ng serve` / PWA)

1. `inicializarWeb()`: `import('jeep-sqlite/loader')` → `defineCustomElements(window)` → `sqlite.initWebStore()`.
2. Requiere el elemento `<jeep-sqlite autoSave="true">` en `src/index.html` (presente) y `src/assets/sql-wasm.wasm` (presente, copiado por `scripts/copiar-sql-wasm.mjs` en `postinstall`).
3. `createConnection(name, encrypted=false, mode='no-encryption', version=0, false)`.
4. Persistencia: `saveToStore(name)` después de cada escritura fuera de transacción (IndexedDB).
5. FTS5 **no existe** en el build de `sql.js` de este proyecto (`no such module: fts5` verificado): se marca `fts_disponible='0'` y la búsqueda usa LIKE.

### Cierre

`cerrar()`: `PRAGMA optimize` + `PRAGMA incremental_vacuum` acotados (no bloquean el cierre) e `sqlite.closeConnection(name, false)` (importante: `readonly=false`, igual que en `createConnection`).

---

## 3. PRAGMAs (`schema.ts`)

```sql
PRAGMA page_size = 4096;        -- 1º: sólo aplica en base vacía
PRAGMA auto_vacuum = INCREMENTAL; -- 2º: queda grabado en cabecera al crear la 1ª tabla
PRAGMA journal_mode = WAL;      -- 3º: después del tamaño de página
PRAGMA synchronous = NORMAL;    -- seguro con WAL
PRAGMA foreign_keys = ON;
PRAGMA temp_store = MEMORY;
PRAGMA cache_size = -8192;      -- 8 MiB
PRAGMA mmap_size = 33554432;    -- 32 MiB (inocuo/ignorado en SQLCipher)
PRAGMA busy_timeout = 5000;
```

Riesgo corregido: antes `page_size`/`auto_vacuum` iban después de `journal_mode`. En una base nueva SQLite puede grabar la cabecera al entrar en WAL y dejar esos valores por defecto; el error sólo se podía corregir con un `VACUUM` completo. Ahora se aplican en el orden correcto antes de cualquier `CREATE TABLE` (verificado en test: `page_size=4096`, `auto_vacuum=2`, `journal_mode=wal`, `foreign_keys=1`).

`mmap_size` no aporta con SQLCipher (no usa mmap); se deja por compatibilidad web.

---

## 4. Migraciones (user_version V1 → V5)

- `MIGRACION_1` (14 tablas + índices) + `PRAGMA user_version = 1` en **una sola transacción** (`execute(..., true)`). Después, `VACUUM` fuera de transacción y sólo en el primer arranque.
- `MIGRACION_2`: `sync_conflictos` + índice único.
- `MIGRACION_3`: `presupuesto` + índice.
- `MIGRACION_4`: limpieza de índices redundantes, NOCASE y trigger FTS por columna.
- `MIGRACION_5` (sync v2, `executeSet` en una transacción): `sync_base` y `sync_payload` en cancha/camiseta/botín/partido, `sync_conflictos.entidad`, `fecha_hora` normalizada a hora local `YYYY-MM-DDTHH:MM` (`NORMALIZAR_FECHA_HORA`, también tras restaurar un backup), descarta conflictos y cursores v1 y encola los partidos finalizados para el servidor v2.
- **Recuperación**: si `user_version < N` pero las tablas de esa migración ya existen (arranque anterior interrumpido), sólo se graba la versión (`tablasExisten()`), evitando el error fatal `table already exists`.
- **Idempotencia verificada** en test real con SQLite (sql.js): V1→V2→V3, CHECKs, FK y reapertura del archivo exportado conservan esquema, datos y versión.

---

## 5. FTS5 (sólo nativo)

- Tabla virtual `partido_fts` con `content='partido'` y `content_rowid='id'`; triggers `partido_fts_ai/ad/au` mantienen el índice.
- **Bug corregido**: con `content=` externo, crear la tabla sobre una base con partidos deja el índice vacío hasta ejecutar `INSERT INTO partido_fts(partido_fts) VALUES('rebuild')`. Antes no se ejecutaba nunca (buscador ciego para datos viejos). Ahora se hace al crear la tabla y cuando `settings.fts_disponible` no es `'1'`.
- **Uso real**: `PartidoRepository.listar()` usa `p.id IN (SELECT rowid FROM partido_fts WHERE partido_fts MATCH ?)` cuando `DatabaseService.busquedaFtsDisponible()` es true, con términos citados (seguro ante comillas). `cancha_nombre`/`camiseta_nombre` siguen con LIKE (no están en FTS).
- Fallbacks: si FTS devuelve vacío (p. ej. subcadena) o falla en ejecución → se reintenta con LIKE `%texto%` (comportamiento histórico intacto).
- Si el build de SQLite/SQLCipher de Android no tuviera FTS5, `configurarBusqueda()` lo captura, loguea la causa y guarda `fts_disponible='0'`: la app sigue abriendo y buscando por LIKE.

---

## 6. Contrato endurecido de `DatabaseService`

```ts
estado: Signal<'cerrada'|'abriendo'|'abierta'|'no-disponible'|'error'>   // estado()
error: Signal<string|null>                                              // error()
escrituras: Signal<number>                                              // escrituras()
busquedaFtsDisponible: Signal<boolean>                                  // sólo nativo
inicializar(): Promise<void>   // memoizada, nunca rechaza, timeout 12 s
reintentar(): Promise<void>    // invalida intento, limpia y reabre
cerrar(): Promise<void>
consultar<T>(sql, valores?): Promise<T[]>
ejecutar(sql, valores?): Promise<{ cambios; ultimoId }>
transaccion<T>(trabajo): Promise<T>
```

- `consultar`/`ejecutar`/`transaccion` lanzan `Error('La base de datos no está abierta.')` (`MENSAJE_BASE_DATOS_CERRADA`) si el estado no es `abierta`, en lugar de esperar indefinidamente.
- Timeout: 12 s (< 20 s del overlay de arranque de `index.html`), estado `error` y mensaje con la causa. `no-disponible` se reserva para falta de plataforma/plugin (p. ej. `jeep-sqlite` ausente).
- Cada fallo: `console.error` con mensaje real + `diagnostics.marcar('db-error')`; éxito: `db-open`; reintento: `db-retry`.
- Limpiezas (`closeConnection`) van con tope de 3 s para que un plugin colgado no cuelgue el reintento.

---

## 7. Performance de base de datos

### Índices nuevos (`INDICES_ESQUEMA`, idempotentes)

| Índice | Consulta que cubre |
| --- | --- |
| `idx_partido_estado_fecha (estado, fecha_hora DESC, id DESC) WHERE eliminado=0` | Listado principal y racha: `WHERE eliminado=0 AND estado='finalizado' ORDER BY fecha_hora DESC, id DESC LIMIT ?` |
| `idx_partido_papelera (eliminado_en DESC) WHERE eliminado=1` | Papelera de partidos |
| `idx_financiamiento_fecha (fecha DESC, id DESC) WHERE eliminado=0` | Listado de movimientos y `resumenMes()` (`fecha LIKE 'YYYY-MM%'`) |
| `idx_financiamiento_papelera (eliminado_en DESC) WHERE eliminado=1` | Papelera de finanzas |
| `idx_foto_entidad_fecha (entidad_tipo, entidad_id, creado_en)` | `listar()` de fotos con `ORDER BY creado_en` |
| `idx_recordatorio_pendiente (fecha_hora, id) WHERE eliminado=0 AND completado=0` | Recordatorios pendientes ordenados por fecha |

Verificado con `EXPLAIN QUERY PLAN` en test: el listado de partidos usa `idx_partido_estado_fecha`. Se mantienen fuera de `user_version` a propósito: una base ya migrada a V3 los recibe sin subir de versión (el formato de backup versiona el esquema por separado) y `IF NOT EXISTS` los hace seguros.

### Auditoría de consultas

- **Sin `SELECT *`**: todos los repositorios listan columnas explícitas (`COLUMNAS`, `COLUMNAS_CON_RELACIONES`).
- **N+1**: no hay bucles con consultas por fila en repositorios. `FotoRepository.primerasPorEntidad()` ya resuelve la primera foto de N entidades en **una** consulta correlacionada. `SyncService.procesarCola` y `BackupService.exportarDatos` iteran tablas (13 consultas fijas), no filas.
- **Paginación**: `PartidoRepository.listar()` tiene cursor (`cursorFecha`/`cursorId`) y `LIMIT` por defecto 50; `stats.porMes`/`usoPorMes` `LIMIT 24`; `records` `LIMIT 5`; `sync_dirty` `LIMIT 50`.
- **Transacciones**: partido (crear/actualizar/eliminar/restaurar), camiseta (sortear/predeterminada), botín, recordatorio y `BackupService.importarDatos` ya agrupan escrituras en una transacción. **Pendiente fuera de scope**: `src/app/core/storage/import.service.ts` (importar JSON) hace un `crear()` por registro sin transacción → N commits/fsync. Recomendación: envolver los bucles en `db.transaccion()` (archivo del Lead/otro scope).
- **Búsqueda**: el LIKE con `%...%` sobre 5 columnas no usa índices; con FTS5 (nativo) ahora se resuelve por índice invertido, con fallback.
- Listas sin `LIMIT` (`papelera`, `foto.listarTodas`, `lesion.listar`, `financiamiento.listar`): volúmenes pequeños (se purgan a 30 días); si crecen, paginar con cursor como partidos.

---

## 8. Riesgos que sólo aparecen en Android (nativo)

1. **Cifrado y secreto**: `androidIsEncryption=true` + `mode='secret'`. El secreto se guarda en `EncryptedSharedPreferences` (clave del Keystore). Si el Keystore se invalida (restauración de backup del sistema, cambio de credenciales del dispositivo) el secreto puede perderse → `setEncryptionSecret` genera uno nuevo y la base existente **no se puede descifrar** (`file is not a database`). Mitigación actual: estado `error` visible + `reintentar()`; recuperación destructiva (borrar la base y recrear) es una decisión de producto pendiente. `allowBackup=false` en el manifest reduce el riesgo.
2. **Clave de 32 bytes en base64**: `btoa` sobre 32 bytes aleatorios (44 caracteres) es una passphrase válida para SQLCipher; no hay derivación PBKDF2 adicional (SQLCipher la aplica internamente). `crypto.getRandomValues` está disponible en el WebView de Capacitor (contexto seguro).
3. **`createConnection(name, encrypted, 'secret', 0, false)`**: el nombre `mifutbolmobile` sin extensión debe coincidir exactamente en `createConnection` y `closeConnection(…, false)`; si no, quedan conexiones huérfanas en el pool nativo. `version 0` significa "sin upgrade statements" (migraciones manuales con `user_version`): no existe downgrade automático.
4. **`capacitor.config.json` compilado**: si se cambia `androidIsEncryption` en `capacitor.config.ts` hay que `npx cap sync android`; el APK usa `android/app/src/main/assets/capacitor.config.json` (hoy con `androidIsEncryption: true` verificado). Si el JS pide cifrado y el nativo no lo tiene habilitado, `createConnection` falla.
5. **FTS5 en el build nativo**: no todos los build de SQLite/SQLCipher de Android incluyen FTS5 (histórico: API 24/25 con SQLite del sistema). La app ya lo tolera (LIKE), pero conviene verificar en dispositivo (§9) y decidir si se mantiene.
6. **WAL + SQLCipher**: funciona, pero deja `-wal` y `-shm` junto a la base. No copiar sólo el `.db` para backups (la app usa export lógico JSON, correcto).
7. **Espacio/almacenamiento**: con poco espacio `open` o la migración pueden fallar; ahora se ve el error real y el botón Reintentar.
8. **`PRAGMA mmap_size`**: ignorado con cifrado; no es un error.
9. **Web vs nativo en la misma build**: `jeep-sqlite/loader` se importa dinámicamente sólo en web: el chunk no se descarga en Android.

---

## 9. Checklist de verificación en dispositivo (Android)

1. **Instalar el APK** (`adb install -r android/app/build/outputs/apk/debug/app-debug.apk`) y abrir la app.
2. **Arranque**: la pantalla de arranque (`index.html`) debe pasar a la UI en < 12 s. Si la DB falla, debe verse el aviso con el mensaje de `DatabaseService.error()` y el botón **Reintentar** (sin pantalla verde vacía).
3. **Logs de consola**: con Chrome `chrome://inspect` sobre el WebView, filtrar `DatabaseService` y `CapacitorSQLite`; no debe haber `[DatabaseService] No se pudo abrir…` en un arranque normal.
4. **Estado de la base**: en la app, crear una cancha/camiseta y un partido → reiniciar la app → los datos siguen (persistencia). Operar sin red (modo avión).
5. **Archivos cifrados**:
   ```powershell
   adb shell run-as com.mifutbol.mobile ls -la databases
   adb shell run-as com.mifutbol.mobile cat databases/mifutbolmobileSQLite.db > db.bin
   ```
   El archivo debe existir; los primeros bytes **no** deben ser `SQLite format 3` (cabecera cifrada). Deben aparecer `-wal`/`-shm`.
6. **Migración**: instalar sobre una versión con datos → abrir → no debe aparecer `table already exists`; `settings` debe conservar datos y `user_version=3`.
7. **Búsqueda FTS**: listar partidos y buscar por rival con palabra completa y con subcadena. Si FTS5 no existe en el build, la búsqueda debe funcionar igual (LIKE) y `settings.fts_disponible='0'`; si existe, `='1'` y el log no muestra el aviso de FTS no disponible.
8. **Reintento**: forzar un error (p. ej. llenar el almacenamiento o denegar el arranque temporal) → tocar Reintentar → la app debe recuperarse sin reinstalar.
9. **Rotación/segundo plano**: cambiar de app y volver; la base no debe reabrirse (memoización) ni duplicar conexiones.
10. **Web (control cruzado)**: `npm start` en navegador → misma app funciona con jeep-sqlite/sql.js y búsqueda por LIKE.

---

## 10. Pendientes / fuera de scope (para el Lead)

1. `src/app/core/storage/import.service.ts`: envolver la importación JSON en `DatabaseService.transaccion()` (hoy N escrituras sueltas).
2. `src/app/core/storage/backup.service.ts`: `VERSION_ESQUEMA = 3` hardcodeado; si en el futuro se sube el esquema, versionar el backup junto con `VERSION_ESQUEMA_x`.
3. `src/app/core/maintenance/maintenance.service.ts`: `intentar()` sigue silenciando errores (aceptable en mantenimiento, pero conviene `console.warn`).
4. Decidir política de recuperación ante base cifrada ilegible (ofrecer "borrar y empezar de cero" con confirmación).
5. Confirmar en dispositivo si el build nativo trae FTS5; si no, evaluar quitar tabla/triggers FTS para ahorrar escrituras (hoy se detecta y se marca `fts_disponible='0'`).
6. Rediseño de migraciones futuras: agregar `MIGRACION_4`/`VERSION_ESQUEMA_4` + actualizar `backup.service`; los índices de `INDICES_ESQUEMA` ya son idempotentes.

---

## 11. Archivos tocados en esta revisión

| Archivo | Cambio |
| --- | --- |
| `src/app/core/db/database.service.ts` | Reescrito: timeout 12 s, `reintentar()`, estados, logs reales, `db-error`, transacciones seguras, PRAGMAs/índices/FTS tolerantes |
| `src/app/core/db/schema.ts` | PRAGMAs reordenados; `INDICES_ESQUEMA`, `REBUILD_BUSQUEDA_FTS`, `TABLAS_MIGRACION_2/3` |
| `src/app/core/db/repositories/partido.repository.ts` | Búsqueda por FTS5 con fallback a LIKE |
| `src/app/core/db/database.service.spec.ts` | Nuevo: 9 tests de apertura/timeout/error/reintento/no-disponible |
| `src/app/core/db/migraciones.spec.ts` | Nuevo: 7 tests del esquema real en SQLite (sql.js) |
| `src/app/core/db/repositories/partido.repository.spec.ts` | Nuevo: 6 tests de búsqueda FTS/LIKE |
| `src/app/core/db/sql-js.d.ts` | Nuevo: tipos mínimos para el harness de tests |
