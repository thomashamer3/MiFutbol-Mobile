# Revisión nativa Android — MiFutbolMobile

Proyecto: `D:\ANIME\Libros\Lenguaje C\Proyectos\MiFutbolIonic\MiFutbol`
Stack: Ionic 9 + Angular 22 standalone + Capacitor 8 (appId `com.mifutbol.mobile`), offline,
SQLite nativo con `@capacitor-community/sqlite` 8.1.1 (`androidIsEncryption=true`) y jeep-sqlite/sql.js en web.

Autor: teammate `android-nativo` (task-1). Fecha: 2026-10-21 (America/Buenos_Aires).
Scope de escritura respetado: solo `android/**`. No se tocó `src/`, `package.json`, `capacitor.config.ts` ni `www/`.

---

## 0. Resumen ejecutivo

1. **El lado nativo NO explica por sí solo el `<ion-router-outlet>` vacío.** El fondo verde oscuro
   (`--mf-bg #0e130c`) sale del CSS **inline** de `www/index.html`; se aplica aunque el JavaScript
   de Angular nunca llegue a ejecutarse. Por lo tanto "se ve el tema oscuro" **no** prueba que los
   guards/DB hayan corrido.
2. **Causa raíz confirmada en emulador (NO nativa):** `PRAGMA journal_mode = WAL` ejecutado con
   `execute()` falla en SQLCipher ("Queries can be performed using SQLiteDatabase query or rawQuery
   methods only") → `"La base de datos no está abierta."` → guards rechazan → outlet vacío. El fix está en
   `src/app/core/db/database.service.ts` pero el APK del emulador es anterior (ver 1.6 y 8.3).
3. **El build nativo está en VERDE** con los cambios de esta revisión (ver 2).
   `.\gradlew.bat :app:assembleDebug --offline` → `BUILD SUCCESSFUL`.
4. **No había build roto por `colors.xml` faltante**: `@color/colorPrimary/colorPrimaryDark/colorAccent`
   se resolvían desde los recursos de la librería `@capacitor/android` (verificado en `R.txt`:
   `color colorPrimary 0x7f060031`, etc.). Igual se dejaron explícitos con la paleta de marca (3.1).
5. **El splash/theme sí estaba mal configurado (cosmético, no causa pantalla pegada)** y quedó corregido
   config-only, sin agregar `@capacitor/splash-screen` ni dependencias npm (1.2 y 3.3).
6. **Kotlin NO es necesario** para esta app. `MainActivity.java` alcanza; Capacitor core y el plugin SQLite
   son Java, y el runtime Kotlin ya está en el APK por dependencias transitivas (4).
7. **Riesgo nativo #1 a descartar en el dispositivo: Android System WebView viejo.** El bundle se compila
   para `Chrome >= 119` (`.browserslistrc`); `minSdk 24` permite Android 7 con WebView de fábrica
   (Chrome 51-60) si nunca se actualizó. En ese caso el JS falla al parsear y la app queda en pantalla
   vacía con el fondo CSS, **sin error visible**. Se agregó diagnóstico en logcat para confirmarlo (3.5).
8. **Assets web:** estaban sincronizados al inicio de la revisión (`index.html` con SHA-256 idéntico
   en `www/` y `android/app/src/main/assets/public/`), pero **ya quedaron desfasados**: a las 17:16
   otro teammate recompiló `www/` (`main-DWVMJBLT.js`) y los assets siguen con `main-Z4BVKHAL.js`.
   Hay que correr `npx cap sync android` (coordinado) y recompilar el APK antes de la prueba final (8.2).

---

## 1. Diagnóstico del arranque nativo

### 1.1 Cadena real de arranque

1. Android inicia `com.mifutbol.mobile.MainActivity` con el tema `@style/AppTheme.NoActionBarLaunch`
   (`AndroidManifest.xml`, activity `.MainActivity`). Ese es el **starting window / splash**.
2. `MainActivity` extiende `com.getcapacitor.BridgeActivity` (Java). `BridgeActivity.onCreate` hace:
   - `getApplication().setTheme(R.style.AppTheme_NoActionBar); setTheme(R.style.AppTheme_NoActionBar);`
     (`node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/BridgeActivity.java:25-26`)
   - `setContentView(R.layout.capacitor_bridge_layout_main)` (línea 28). Si falla, muestra
     `R.layout.no_webview` (línea 30) — o sea, "no hay WebView" **se vería como pantalla de error**, no
     como fondo vacío.
   - Crea el `Bridge` y carga `assets/public` vía servidor local (por defecto `https://localhost`).
3. El proyecto **redefine** `AppTheme.NoActionBar` (`res/values/styles.xml`), mismo nombre que el estilo
   de la librería de Capacitor; por merge de recursos gana el de la app
   (`Theme.AppCompat.DayNight.NoActionBar`, sin ActionBar). Correcto y necesario para que
   `AppCompatActivity` no crashee.
4. `res/layout/activity_main.xml` **no se usa** (es el layout de plantilla viejo); Capacitor infla su
   propio `capacitor_bridge_layout_main`. No conviene personalizarlo esperando efecto.

**Conclusión:** no hay ningún punto nativo que deje el router vacío; si el `Bridge` no arrancara,
verías el layout de error de Capacitor. El problema está en la capa web que corre dentro del WebView.

### 1.2 Splash: por qué NO es la pantalla pegada

- No está instalado `@capacitor/splash-screen` (no figura en `package.json` ni en
  `capacitor.plugins.json`) y **nadie llama** `SplashScreen.installSplashScreen()`.
- El tema de lanzamiento es `Theme.SplashScreen` (androidx `core-splashscreen` 1.2.0), pero
  `postSplashScreenTheme` **solo lo consume** `SplashScreen.installSplashScreen()`; al no llamarse,
  su ausencia **no** deja el splash pegado ni crashea.
- En Android 12+ el splash del sistema se descarta automáticamente al primer frame; en < 12 el
  starting window se reemplaza cuando `BridgeActivity` hace `setContentView`.
- Lo que sí provocaba el estado anterior: el tema declaraba solo `android:background=@drawable/splash`
  (fondo de **vistas**, no de la **ventana**). Resultado: en < Android 12 la ventana inicial usaba el
  splash genérico de la librería (`compat_splash_screen_no_icon_background`, fondo
  `?android:colorBackground` y sin marca) y en Android 12+ el icono por defecto es el robot de Android
  (`@android:drawable/sym_def_app_icon`). Es decir: **splash inconsistente/marca ausente**, no bloqueo.
- Recomendación: **config-only** (ya aplicado). Instalar `@capacitor/splash-screen` solo tendría sentido
  si se quiere controlar `hide()` desde Angular cuando la DB/guards estén listos; requiere dependencia npm
  + `cap sync` y no aporta a la causa raíz de la pantalla vacía. **No se instaló**; decisión del Lead.

### 1.3 ¿Por qué el fondo verde no prueba que Angular arrancó?

`www/index.html` incluye **todo el CSS crítico inline** (variables `--mf-*`, `--mf-bg:#0e130c` en modo
oscuro, `body{background:...}`). Ese bloque <style> se aplica sin ejecutar una sola línea de JS. Un error
de parseo/carga del bundle Angular deja exactamente el síntoma del usuario: fondo correcto + UI ausente.

### 1.4 El "sospechoso nativo" fuerte: WebView viejo

- `.browserslistrc`: `Chrome >=119`, `Firefox >=119`, `Edge >=119`, `Safari >=17`, `iOS >=17`.
  El build transpila para ese target.
- `minSdkVersion = 24` (Android 7.0). Un equipo con Android 7/8 y **Android System WebView de fábrica
  sin actualizar** (p. ej. Chrome 51-60, equipos sin Play Store o con WebView deshabilitado) no puede
  parsear el bundle moderno → `SyntaxError` → pantalla vacía con fondo. Capacitor no lo detecta:
  su gate `android.minWebViewVersion` por defecto es 60 (`Bridge.java:105 DEFAULT_ANDROID_WEBVIEW_VERSION = 60`)
  y no muestra error.
- Cómo confirmarlo (ver 7): logcat `MiFutbolNative` (nuevo), `chrome://inspect` con el APK debug
  (Capacitor habilita remote debugging automáticamente en builds debuggable:
  `CapConfig.java:286` + `Bridge.java:624`), y `adb shell dumpsys webviewupdate`.

### 1.5 Otras verificaciones nativas hechas

| Ítem | Resultado |
|---|---|
| `capacitor.plugins.json` | 12 plugins, incluye `@capacitor-community/sqlite` (`CapacitorSQLitePlugin`) |
| `capacitor.build.gradle` | 12 `implementation project(...)`; coherente 1:1 con `capacitor.plugins.json` |
| `capacitor.settings.gradle` | incluye `capacitor-android` + 12 plugins, rutas a `node_modules` correctas |
| `capacitor-cordova-android-plugins` | vacío (solo `.gitkeep`), sin plugins Cordova |
| `assets/public` vs `www` | Al inicio: `index.html` SHA-256 idéntico, chunks idénticos; 105 vs 103 archivos (extra `cordova.js`/`cordova_plugins.js` de `cap sync`). **A las 17:16 cambió `www/` → desfasado, ver 8.2** |
| `capacitor.config.json` (generado) | coherente con `capacitor.config.ts` (appId, webDir, `CapacitorSQLite.androidIsEncryption=true`) |
| `MainActivity` | extiende `BridgeActivity`; sin crashes propios; ver 3.5 (se agregó diagnóstico) |

**Nota DB (fuera de mi scope, para el Lead/task-2):** un fallo de apertura de SQLite se vería en
`adb logcat -s CapacitorSQLite` y en la consola del WebView; nativo no hay blocker (`libsqlcipher.so`
presente y válida para las 4 ABIs, ver 5.2).

### 1.6 Reproducción en emulador: causa raíz confirmada (NO nativa)

Con el emulador del Lead (Android 17 / SDK 37, WebView `145.0.7632.218`) y el APK viejo
(`main-Z4BVKHAL.js`, build 17:06) se reprodujo la pantalla vacía y se capturó el error exacto:

1. La app arranca, Angular ejecuta (Preferences `get tema`, Capacitor/Console activo) → **no** es WebView
   viejo ni crash nativo.
2. SQLCipher nativo carga y abre bien: `libsqlcipher.so x86_64 … ok`, `createConnection`,
   `setEncryptionSecret`, `open`, `SQLiteConnection: Database keying operation returned:0`.
3. Primer PRAGMA del servicio: `CapacitorSQLite.execute({"statements":"PRAGMA journal_mode = WAL;"})` →
   nativo: `*** ERROR Execute: unknown error (code 0): Queries can be performed using SQLiteDatabase
   query or rawQuery methods only.` (RetHandler, 20:21:37.97).
4. Acto seguido: `Capacitor/Console E "ERROR Error: La base de datos no está abierta."` → los guards
   async rechazan la navegación → `<ion-router-outlet>` vacío. Screenshot: solo fondo CSS (en modo claro
   `#f5f8f2`; en modo oscuro se ve el verde `#0e130c`). Después de eso no hay más logs: la app queda ahí.

**Conclusión:** la causa de la pantalla vacía es la capa DB (PRAGMA por `execute()` en SQLCipher), no el
lado nativo. La corrección ya está en `src/app/core/db/database.service.ts` (17:22:33:
`ejecutarPragma()` intenta `query()` primero y cae a `execute()`; hay specs que cubren el caso), pero el
APK del emulador y `android/app/src/main/assets/public` son anteriores a ese fix. Falta la secuencia
build web → `cap copy/sync` → rebuild APK que ejecuta el Lead (8.3).

---

## 2. Estado de compilación (verificado)

Entorno correcto (el `java` del PATH es 1.8 y **no sirve**):

```powershell
$env:JAVA_HOME = 'C:\Users\tefii\scoop\apps\temurin21-jdk\current'   # Temurin 21.0.12.1
cd android
.\gradlew.bat :app:assembleDebug --offline
```

Resultados:

- Línea base (sin cambios): `BUILD SUCCESSFUL in 2s` — 292 tasks up-to-date.
- Tras cambios de recursos/splash/manifest: `BUILD SUCCESSFUL in 27s` — 292 tasks (10 executed).
- Salida: `android/app/build/outputs/apk/debug/app-debug.apk` (~20,3 MB; ver 5.3).
- Versiones: Gradle wrapper 9.8.0, AGP 9.4.1, Java 21, config cache activo
  (`android/gradle/wrapper/gradle-wrapper.properties`, `android/build.gradle:10`, `android/gradle.properties`).

> ⚠️ El APK es *debug* y se firma con `debug.keystore`; para el usuario final hay que generar
> release firmado (hoy no hay `signingConfig`) o subir el APK debug con las limitaciones conocidas.
> `assembleRelease` sin configuración de firma produce `app-release-unsigned.apk`.

### 2.1 Verificación extra de `MainActivity.java` (sin Gradle)

El `assembleDebug` verde de las 17:13 fue **antes** de agregar el diagnóstico de WebView a
`MainActivity.java`. Gradle quedó pausado por pedido del Lead (competía por RAM con el emulador), así que
se verificó la compilación de esa clase de forma aislada con Temurin 21, `android.jar` (API 36), el
`classes.jar` real de `@capacitor/android` y los AARs de AndroidX:

```powershell
$env:JAVA_HOME = 'C:\Users\tefii\scoop\apps\temurin21-jdk\current'
& "$env:JAVA_HOME\bin\javac.exe" -encoding UTF-8 -source 21 -target 21 -nowarn ^
  -classpath "$env:LOCALAPPDATA\Android\Sdk\platforms\android-36\android.jar;<capacitor>\classes.jar;<androidx>\*" ^
  -d "$env:TEMP\mf-javac-out" android\app\src\main\java\com\mifutbol\mobile\MainActivity.java
# EXIT: 0  ->  com\mifutbol\mobile\MainActivity.class
```

**Secuencia final (la corre el Lead, para no competir con el emulador):** `npm run build` →
`npx cap copy android` (o `cap sync`) → `.\gradlew.bat :app:assembleDebug --offline` →
reinstalar `app-debug.apk` en `emulator-5554`. Esa secuencia también valida el build completo de
`MainActivity.java` (y de recursos/manifest, ya verdes).

---

## 3. Cambios aplicados (todos dentro de `android/**`)

### 3.1 `android/app/src/main/res/values/colors.xml` (NUEVO)

Paleta de marca explícita, en lugar de depender de los colores por defecto de la librería de Capacitor:

```xml
<color name="colorPrimary">#2F6A1F</color>
<color name="colorPrimaryDark">#214A14</color>
<color name="colorAccent">#5AA331</color>
<color name="mifutbol_splash_bg">#F5F8F2</color>
```

### 3.2 `android/app/src/main/res/values-night/colors.xml` (NUEVO)

`mifutbol_splash_bg = #0E130C` para que el splash acompañe el modo oscuro.

### 3.3 `android/app/src/main/res/values/styles.xml` (EDITADO)

`AppTheme.NoActionBarLaunch` sigue con `parent="Theme.SplashScreen"` pero ahora declara los dos caminos:

- Android 12+ (API 31+): `windowSplashScreenBackground=@color/mifutbol_splash_bg`,
  `windowSplashScreenAnimatedIcon=@mipmap/ic_launcher_foreground`,
  `windowSplashScreenAnimationDuration=200`.
- `postSplashScreenTheme=@style/AppTheme.NoActionBar` (requisito de `androidx.core.splashscreen`;
  deja todo listo si algún día se instala `@capacitor/splash-screen`).
- Android < 12: `android:windowBackground=@drawable/splash` (antes solo estaba `android:background`,
  por eso la ventana inicial mostraba el splash genérico) + se mantiene `android:background`.

### 3.4 `android/app/src/main/AndroidManifest.xml` (EDITADO)

Se agregaron permisos que **faltaban** y que sí usa la app:

```xml
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

Motivo: `src/app/features/canchas/cancha-form.page.ts` llama `Geolocation.requestPermissions()` /
`getCurrentPosition()`, y `@capacitor/geolocation` **no** declara esos permisos por sí solo
(verificado en los manifests de `node_modules/@capacitor/*`). Sin ellos, la petición devuelve
`denied` en el dispositivo.

También se agregaron `<uses-feature ... android:required="false">` para cámara, autofocus, location y
GPS (evita filtrado en Play y permite instalar en equipos sin esos sensores; la app es offline y esos
flujos son opcionales).

**Permisos ya aportados por plugins** (verificados en el manifest mergeado, no hace falta duplicarlos):
`POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `VIBRATE`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`,
`ACCESS_NETWORK_STATE`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`.

Cámara: `@capacitor/camera` usa intents del sistema (ACTION_IMAGE_CAPTURE / Photo Picker), **no**
requiere `android.permission.CAMERA`. Si algún día se usa acceso directo a cámara, ahí sí agregarlo.

Foreground service: no es necesario; `@capacitor/local-notifications` usa AlarmManager/JobScheduler
(sin `FOREGROUND_SERVICE`).

### 3.5 `android/app/src/main/java/com/mifutbol/mobile/MainActivity.java` (EDITADO, sigue en Java)

Se agregó **solo diagnóstico** (no cambia UI ni comportamiento):

- Log con tag `MiFutbolNative` de la versión mayor de Chromium del WebView
  (`WebSettings.getDefaultUserAgent` + parseo `Chrome/(\\d+)`).
- Si es < 119: `Log.e` explicando que el bundle asume `.browserslistrc Chrome >=119` y que hay que
  actualizar "Android System WebView".
- Log de `MainActivity.onCreate completado` como hito de arranque.

Todo dentro de `try/catch (Throwable)`: si un equipo tiene el WebView roto, la app no crashea por el log.

### 3.6 Lo que NO se cambió (a propósito)

- `app/build.gradle`: NO se tocó `minifyEnabled false`, `applicationId`, `versionCode/Name` ni las flags
  `-PdividirAbis`/`-PvariantesAndroid` (ya existían y funcionan). Ver 5.4 para la decisión sobre R8.
- `gradle.properties`: `android.builtInKotlin=false` se mantiene (ver 4).
- `package.json` / `capacitor.config.ts` / `www` / `src`: fuera de scope; recomendaciones al Lead en 8.
- `MainActivity` **no** llama `SplashScreen.installSplashScreen()`: `BridgeActivity` ya cambia de tema y
  setea su content view en `onCreate`; agregar la llamada solo arriesga "theme thrash" sin beneficio
  visible (el splash del sistema se descarta solo). El splash queda resuelto config-only.

---

## 4. ¿Kotlin es necesario? — **No** (recomendación: quedarse en Java)

### 4.1 Situación actual

- La única clase propia del módulo app es `MainActivity.java` (5 líneas originales, hoy un poco más por el
  log de diagnóstico). Extiende `BridgeActivity` (Java).
- `android/gradle.properties`: `android.builtInKotlin=false` → AGP 9 **no** compila `.kt` del módulo app.
  Si se agrega un `.kt` en `app/src/main/java/`, el build falla salvo que se active
  `android.builtInKotlin=true` (AGP 9) o se aplique `org.jetbrains.kotlin.android`.
- `@capacitor/android` (core) y `@capacitor-community/sqlite`: **100% Java**
  (0 archivos `.kt` frente a 91 `.java` en sus fuentes revisadas).
- **Pero** varios plugins oficiales SÍ son Kotlin: `@capacitor/camera`, `@capacitor/filesystem`,
  `@capacitor/geolocation`, `@capacitor/local-notifications`. Sus módulos aplican el plugin Kotlin y
  el build los compila (se ve `:capacitor-camera:compileDebugKotlin`, `:capacitor-filesystem:...`).
- El **runtime** Kotlin ya viaja en el APK: `org.jetbrains.kotlin:kotlin-stdlib:2.2.10` y
  `kotlinx-coroutines` aparecen en `debugRuntimeClasspath` (transitivos de `androidx.room:room-runtime:2.6.1`
  que usa el plugin SQLite y de los plugins Kotlin).

### 4.2 Conclusión

- **No es necesario escribir Kotlin** para esta app. `MainActivity` en Java es lo correcto: es una clase
  de 1 método, sin ventajas de Kotlin (coroutines/null-safety compilada) que se aprovechen.
- Migrar `MainActivity` a Kotlin **no reduce peso** (kotlin-stdlib ya está en el APK) pero **agrega**
  configuración de toolchain (`android.builtInKotlin=true` o `kotlin-android`), tiempo de build y una
  fuente más de errores de versión Kotlin/AGP. **No conviene.**
- Si en el futuro se escribe un plugin nativo propio grande, ahí sí evaluar Kotlin (habilitando
  `android.builtInKotlin=true`). Documentarlo en ese momento; no migrar "por las dudas".
---

## 5. Performance / robustez nativa

### 5.1 SDKs y versiones

| Ítem | Valor | Nota |
|---|---|---|
| minSdk | 24 (Android 7.0) | ojo con WebView de fábrica viejo (1.4) |
| compileSdk / targetSdk | 36 / 36 | Android 16 |
| AGP / Gradle / Java | 9.4.1 / 9.8.0 / 21 | coherentes |
| ABIs empaquetadas | arm64-v8a, armeabi-v7a, x86, x86_64 | universal por defecto |

### 5.2 Android 15/16 (target 36)

- **Edge-to-edge obligatorio** desde target 35 (sin opt-out en 36): el WebView dibuja detrás de
  barras/cutout. El `index.html` ya tiene `viewport-fit=cover` e Ionic maneja `--ion-safe-area-*`;
  no es causa de pantalla vacía, pero probar en equipos con notch/navegación gestual.
- **Páginas de 16 KB (Android 15+/16)**: verificado que es compatible:
  - `libsqlcipher.so` y `libimage_processing_util_jni.so` (4 ABIs) tienen `PT_LOAD p_align = 0x4000` (16 KB).
  - En el APK los `.so` van `compression=0` (stored) y con offset alineado a 16 KB
    (`mod 16384 = 0` en los 12 .so). `android:extractNativeLibs="false"` en el manifest mergeado.
- **Predictive back**: no se tocó; Capacitor maneja el back con su listener (sin
  `enableOnBackInvokedCallback` declarado → comportamiento legacy, estable).

### 5.3 Composición del APK (debug actual, ~20,3 MB)

| Componente | Comprimido | Sin comprimir | Detalle |
|---|---|---|---|
| `classes*.dex` (16 dex) | 7,31 MB | 18,21 MB | debug sin minify |
| `lib/**` (12 .so) | 7,41 MB | 7,41 MB | stored (necesario para 16 KB) |
| `assets/public` (105) | 1,51 MB | 3,38 MB | bundle web + `sql-wasm.wasm` 0,62 MB |
| `res/` + `resources.arsc` | 2,37 MB | 2,68 MB | recursos + arsc |
| firma/alineación/central dir | ~1,7 MB | — | overhead de empaquetado |

Peso dominado por: 4 ABIs de `libsqlcipher.so` (2,00 / 1,00 / 2,14 / 2,13 MB) y dex debug sin R8.
`sql-wasm.wasm` no se usa en Android (ahí se usa el plugin nativo); se podría excluir del APK, pero
cambiar `aaptOptions`/assets se considera riesgo innecesario por 0,6 MB (no aplicado).

### 5.4 ABIs, variantes, R8/minify

- Ya existen dos flags útiles (no requieren editar nada):
  - `-PdividirAbis`: activa `splits.abi` con arm64-v8a/armeabi-v7a/x86_64 + `universalApk true`.
    Recomendado para distribuir: APKs por ABI pesan mucho menos (la universal queda igual).
  - `-PvariantesAndroid`: crea flavors `android7/android8/android10/android13` con minSdk 24/26/29/33.
- `release { minifyEnabled false }` (`android/app/build.gradle:59-64`) — sin R8. Consecuencia: APK grande y
  dex sin optimizar. **Habilitar R8 es posible** (Capacitor publica `consumerProguardFiles` con
  `-keep @com.getcapacitor.annotation.CapacitorPlugin public class *` y `-keep public class * extends
  com.getcapacitor.Plugin`, ver `node_modules/@capacitor/android/capacitor/build.gradle:50`), pero
  **no se aplicó**: un error de R8 en plugins cargados por nombre desde `capacitor.plugins.json` solo se
  detecta probando en dispositivo y el usuario está priorizando la pantalla vacía. Cuando haya release
  estable, habilitar en una rama aparte y probar cámara/geolocalización/notificaciones/SQLite.

### 5.5 Seguridad / backup / archivos

- `allowBackup="false"` + `fullBackupContent="false"` + `data_extraction_rules` que excluye
  root/file/database/sharedpref/external: **correcto** con SQLCipher (evita restaurar una DB cifrada sin
  su clave). Mantener.
- `file_paths.xml` declara `external-path path="."` y `cache-path path="."`: amplio pero funcional para
  FileProvider de la app (share/cámara). No se tocó para no romper flujos; si se quiere endurecer, acotar
  a subcarpetas propias.
- Mixed content: Capacitor setea `MIXED_CONTENT_ALWAYS_ALLOW` (offline, bajo riesgo). Sin cambios.

### 5.6 WebView / flags observados (Capacitor 8)

- JS, DOM storage y geolocalización habilitados; zoom deshabilitado salvo config (`Bridge.java` ~586-624).
- **Remote debugging**: activo automáticamente en builds *debug*
  (`CapConfig.java:286`, `Bridge.java:624`) → usar `app-debug.apk` + `chrome://inspect` para ver la
  consola del WebView. En release **no** queda expuesto (correcto).
- `backgroundColor` del WebView: Capacitor lo lee de `android.backgroundColor`/`backgroundColor` de
  `capacitor.config.ts` (hoy no está configurado). Recomendación para el Lead: agregar
  `backgroundColor: '#0e130c'` (o el que corresponda al tema inicial) para evitar flash blanco entre
  el splash y el primer paint de Angular; se propaga a `assets/capacitor.config.json` con `cap sync`.
  **No aplicado por scope** (archivo raíz del Lead).

---

## 6. Comandos de recreación / verificación

### 6.1 Build nativo (Windows PowerShell)

```powershell
$env:JAVA_HOME = 'C:\Users\tefii\scoop\apps\temurin21-jdk\current'
cd android
.\gradlew.bat :app:assembleDebug --offline
# APK: android\app\build\outputs\apk\debug\app-debug.apk

# Variantes / splits (opcionales)
.\gradlew.bat :app:assembleDebug --offline -PdividirAbis
.\gradlew.bat :app:assembleDebug --offline -PvariantesAndroid
.\gradlew.bat :app:assembleRelease --offline      # sin firmar (no hay signingConfig)

# Liberar RAM / reiniciar daemons
.\gradlew.bat --stop
```

### 6.2 Verificar assets web sincronizados (sin correr cap sync)

```powershell
(Get-FileHash www\index.html).Hash -eq (Get-FileHash android\app\src\main\assets\public\index.html).Hash
$w = Get-ChildItem www\*.js | Select-Object -ExpandProperty Name | Sort-Object
$q = Get-ChildItem android\app\src\main\assets\public\*.js | Select-Object -ExpandProperty Name | Sort-Object
Compare-Object $w $q
```

Si difieren: el flujo correcto es `npm run build` → `npx cap sync android` → rebuild del APK.
`cap sync` toca `android/` completo y debe coordinarse (ver 8).

### 6.3 Instalar y ver en dispositivo

```powershell
adb devices
adb uninstall com.mifutbol.mobile          # limpia datos viejos / firma distinta
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
adb shell pm clear com.mifutbol.mobile
adb logcat -c
adb logcat -s MiFutbolNative:V Capacitor:V CapacitorSQLite:V chromium:V AndroidRuntime:E
adb shell dumpsys webviewupdate
adb shell getprop ro.build.version.sdk
```

---

## 7. Checklist de prueba en dispositivo (para el bug de pantalla verde)

1. **Instalar el APK debug** (no release) para tener remote debugging.
2. Abrir la app y mirar `adb logcat -s MiFutbolNative`:
   - Debe aparecer `WebView Chromium <N> OK (minimo 119)` y `MainActivity.onCreate completado`.
   - Si dice `WebView Chromium <N> < 119`: **causa raíz encontrada** → actualizar "Android System WebView"
     (Play Store) o subir el mínimo del proyecto; el JS no puede correr en ese equipo.
   - Si no aparece nada del tag: la app no llegó a `MainActivity.onCreate` (crash temprano:
     mirar `AndroidRuntime:E` / `FATAL EXCEPTION`).
3. **chrome://inspect** desde la PC (dispositivo conectado por ADB, app abierta):
   - Si la consola muestra `Uncaught SyntaxError` / "Unexpected token": problema de WebView/bundle
     (1.4) o assets desincronizados.
   - Si Angular arrancó pero el outlet está vacío: buscar errores de guards/DB/SQLite en consola;
     pasar el detalle a quien lleve task-2/Lead.
   - Si hay errores `CapacitorSQLite`: `adb logcat -s CapacitorSQLite` y reportar el mensaje exacto
     (clave de cifrado, `open`, etc.).
4. Splash: en frío debe verse el icono de marca sobre fondo `#F5F8F2` (claro) / `#0E130C` (oscuro) y
   luego la UI; no debe quedar pegado.
5. Modo claro/oscuro del sistema: repetir 2 y 4.
6. Rotación y botón atrás (con `configChanges` no se recrea la activity; back debe navegar/cerrar).
7. Permisos de ubicación: abrir formulario de cancha → debe aparecer el diálogo de permiso;
   `adb shell dumpsys package com.mifutbol.mobile | findstr ACCESS_FINE_LOCATION`.
8. Notificaciones: programar una; aparece el pedido de `POST_NOTIFICATIONS`. En Android 14+ verificar
   "Alarmas y recordatorios" (`SCHEDULE_EXACT_ALARM` puede estar denegado por defecto → notificación
   inexacta; si la app necesita precisión, pedir acceso o usar `allowWhileIdle`).
9. Modo avión / sin red: la app debe abrir igual (es offline).
10. Tras cualquier cambio web: rebuild `www` → `cap sync` → rebuild APK y repetir 1-3.

---

## 8. Pendientes y recomendaciones (en orden)

1. **[Lead, bloqueante del diagnóstico]** Confirmar en el equipo del usuario la versión de WebView
   (`adb shell dumpsys webviewupdate` o chrome://inspect). Si es < 119, ese es el problema real y no
   SQLite/guards. Si es moderno, seguir con consola del WebView (SyntaxError vs errores de Angular/DB).
2. **[Coordinado, CONFIRMADO PENDIENTE]** Cuando task-3/Lead terminen los cambios web: `npm run build` →
   `npx cap sync android` → recompilar APK. Estado al 2026-10-21 17:25: `www/` fue recompilado
   (17:16:46) y **quedó desfasado** respecto de `android/app/src/main/assets/public/`:
   - www `index.html` SHA-256 = `D538FBD7...F5698590`, referencia `main-DWVMJBLT.js`.
   - assets `index.html` SHA-256 = `071CBD73...A2AFF6`, referencia `main-Z4BVKHAL.js`.
   - Listas de chunks distintas. **No se corrió `npx cap sync`** (archivos compartidos / coordinación con
     el Lead). Hasta sincronizar, cualquier APK que se compile con estos assets carga el bundle web VIEJO.
3. **[HANDOFF al Lead]** Secuencia final: `npm run build` → `npx cap copy android` →
   `.\gradlew.bat :app:assembleDebug --offline` → instalar en `emulator-5554` y verificar. El Lead pidió
   expresamente que **no** corra Gradle ni `cap sync` (evitar carreras); `MainActivity.java` ya está
   verificado con `javac` aislado (2.1) y recursos/manifest compilaron en el `assembleDebug` de las 17:13.
   Tras reinstalar, repetir el checklist de 7: el log `MiFutbolNative` debe decir
   "WebView Chromium 145 OK" y no debe aparecer "PRAGMA journal_mode" fallando.
4. **Opcional, decisión del Lead:** `@capacitor/splash-screen` solo si se quiere controlar `hide()`
   desde Angular (requiere npm + cap sync + build). No hace falta para la pantalla vacía.
5. **Opcional:** `backgroundColor: '#0e130c'` en `capacitor.config.ts` (anti flash blanco).
6. **Opcional (release):** habilitar R8/minify con prueba en dispositivo; medir APK con
   `-PdividirAbis` (hoy no se midió el peso por ABI).
7. **Opcional:** excluir `assets/public/assets/sql-wasm.wasm` del APK Android (~0,6 MB) si se confirma
   que el camino web de sql.js nunca se usa en nativo. Riesgo bajo pero no verificado en dispositivo.
8. **No migrar a Kotlin** (4).

---

## 9. Anexo: supuestos corregidos respecto del pedido original

| Supuesto del pedido | Realidad verificada |
|---|---|
| "`colors.xml` no existe → build roto" | El build **no** estaba roto: los colores se resolvían desde `@capacitor/android`. Se dejaron explícitos igual. |
| "Splash sin `postSplashScreenTheme` puede quedar pegado" | No puede quedar pegado porque nunca se llama `SplashScreen.installSplashScreen()` ni se usa `@capacitor/splash-screen`. Era cosmético (splash genérico). Corregido config-only. |
| "`Theme.SplashScreen` es la causa de la pantalla verde" | No: el verde `#0e130c` es CSS inline del WebView. El splash no pinta verde de marca. |
| "Falta CAMERA en el manifest" | `@capacitor/camera` usa intents; no requiere `CAMERA`. Lo que sí faltaba era **ubicación** (agregado). |
| "APK ~19,8 MB" | Composición medida (~20,3 MB debug): 4 ABIs + 16 dex sin R8. Ver 5.3. |
