# MiFutbol Mobile

App móvil para registrar tus partidos de fútbol, tu equipamiento y tu rendimiento como jugador. Funciona **100 % sin conexión**: todo se guarda en una base SQLite cifrada en el teléfono. Si querés, se sincroniza con [MiFutbolC](#sincronización-con-mifutbolc) (la versión de escritorio) a través de un servidor PocketBase propio.

Hecha con **Ionic 9 + Angular 22 + Capacitor 8**. Plataforma objetivo: Android (también corre en el navegador para desarrollo).

---

## Funcionalidades

### Partidos
- Carga rápida: cancha, camiseta, botín, equipo, fecha y hora, goles, asistencias, modalidad y resultado.
- Amistosos con **diferencia de goles** firmada según el resultado (victoria +N, derrota −N).
- Detalle opcional: rendimiento, cansancio y estado de ánimo (1–10), eventos clave, detalle de goles y asistencias, clima, precio.
- **Borradores**: guardá un partido a medias y terminalo después.
- Favoritos, duplicar partido, búsqueda de texto completo (FTS5) y filtros.
- **Clima automático** del día del partido vía [Open-Meteo](https://open-meteo.com/) (pronóstico o histórico), sin API key.
- Hasta 3 fotos por partido, comprimidas antes de guardarse.

### Armario y lugares
- **Camisetas** con fotos, color, temporada, costo, estadísticas por camiseta y gráfico de uso por mes. Podés marcar una como predeterminada.
- **Botines**, **canchas** (dirección, precio día/noche, horario, servicios, ubicación) y **equipos**.

### Estadísticas y progreso
- **Inicio** con tus métricas principales, último partido y accesos rápidos.
- **Estadísticas**: resumen, por camiseta, por cancha, récords (mejor racha, top 5 de goles y asistencias) y gráfico mensual.
- **Logros**: hitos calculados a partir de tus partidos.
- **Carrera**: tu perfil e historial como jugador.
- **Calendario** de partidos.
- **Resumen para compartir**: genera una imagen con tus estadísticas.

### Más
- **Lesiones**: fecha, estado y notas.
- **Finanzas**: ingresos, gastos, balance mensual y presupuesto.
- **Recordatorios** con notificaciones locales.
- **Papelera**: lo que eliminás se puede restaurar durante 30 días.

### Seguridad y datos
- Base SQLite **cifrada** en Android.
- **Bloqueo con contraseña** opcional (PBKDF2).
- **Backups cifrados** en el dispositivo (se conservan los últimos 3), para compartir o restaurar.
- **Importación JSON** desde MiFutbolC (`mifutbolmobile_import.json`): canchas, camisetas, equipos, botines, partidos, lesiones, finanzas y recordatorios.
- Tema claro y oscuro.

---

## Stack

| Capa | Tecnología |
| --- | --- |
| UI | Ionic 9 (`@ionic/angular`), Ionicons |
| Framework | Angular 22: componentes standalone, signals, zoneless, `OnPush` |
| Nativo | Capacitor 8: Camera, Filesystem, Geolocation, Local Notifications, Network, Preferences, Share, Haptics, Status Bar |
| Datos | `@capacitor-community/sqlite` en Android; `sql.js` + `jeep-sqlite` en el navegador |
| Gráficos | Chart.js + ng2-charts |
| Fechas | date-fns (locale `es`) |
| Sincronización | PocketBase 0.40 (API REST) |
| Tests y calidad | Vitest + jsdom, ESLint (angular-eslint) |

---

## Requisitos

- **Node.js 22** y npm
- Para Android: **JDK 21** y Android SDK (compileSdk 36, minSdk 24). Android Studio es opcional.

## Puesta en marcha

```bash
npm install        # postinstall copia sql-wasm.wasm a src/assets
npm start          # ng serve → http://localhost:4200
```

En el navegador la base vive en IndexedDB (vía `jeep-sqlite`), así que los datos persisten entre recargas.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm start` | Servidor de desarrollo |
| `npm run build` | Build de producción en `www/` |
| `npm run test:ci` | Corre todos los tests una vez |
| `npm test` | Tests en modo watch |
| `npm run lint` | ESLint |

## Generar el APK (Android)

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug        # Windows: gradlew.bat assembleDebug
```

El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`. Para publicar en Play Store hace falta un build `release` firmado con tu propia keystore.

---

## Sincronización con MiFutbolC

La sincronización es **opcional**: la app funciona completa sin ella. Usa el contrato de sync **v2**, común a MiFutbolC, MiFutbolC#, MiFutbolR y esta app.

El servidor PocketBase vive en el repo hub **MiFutbolServidor**: ahí están las migraciones (`pb_migrations/`, con las colecciones `canchas_sync`, `camisetas_sync`, `botines_sync` y `partidos_sync`), el contrato (`CONTRATO_SYNC.md`) y los fixtures. Ya no hace falta importar un esquema a mano.

1. En MiFutbolServidor, levantá PocketBase con las migraciones aplicadas:
   ```powershell
   pwsh -File scripts/iniciar.ps1
   ```
2. Creá un usuario para la app.
3. En la app: **Más → Sincronización**, cargá la URL del servidor, el email y la contraseña.

Canchas, camisetas, botines y partidos primero se bajan y después se suben, en ese orden. Si un registro cambió en los dos lados desde la última sync, la app muestra el conflicto para que elijas cuál queda. Los borradores no se suben hasta que los finalizás.

---

## Estructura

```
src/app/
├── core/            # servicios sin UI
│   ├── db/          # DatabaseService, migraciones, repositorios por entidad
│   ├── sync/        # cliente PocketBase y lógica de sincronización
│   ├── storage/     # backups e importación JSON
│   ├── auth/        # bloqueo y guards
│   ├── crypto/      # hash de contraseña (PBKDF2)
│   ├── weather/     # clima con Open-Meteo
│   ├── platform/    # fotos, miniaturas, notificaciones, resumen compartible
│   ├── i18n/        # todos los textos de la app (textos.ts)
│   └── ...
├── features/        # una carpeta por pantalla (partidos, armario, estadísticas, ...)
└── shared/          # pipes, componentes de UI, guards y modelos compartidos
```

Documentación técnica adicional:
- [`docs/SQLITE-REVISION.md`](docs/SQLITE-REVISION.md): arranque de la base, migraciones, PRAGMAs, FTS5 e índices.
- [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md): mediciones y optimizaciones de carga.

---

## Licencia

Copyright (C) 2026 Thomas Hamer

Este proyecto se distribuye bajo la **GNU General Public License v3.0** (ver [`LICENSE`](LICENSE)).

En resumen: podés usar, estudiar, modificar y redistribuir el código, pero si publicás una versión modificada (por ejemplo, en una tienda de apps) tenés que liberar su código fuente bajo la misma licencia GPL-3.0 y mantener los avisos de copyright.

PocketBase, incluido en `pocketbase_0.40.6_windows_amd64/`, conserva su propia licencia MIT.
