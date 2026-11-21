# Rendimiento web — MiFutbolMobile

Revisión de rendimiento del frontend (Ionic 9 / Angular 22 standalone / Capacitor 8).
Fecha: 2026-10-21. Autor: teammate `web-perf` (task-3).

> Objetivo: arranque más rápido y pantallas más livianas en el WebView de Android,
> sin agregar dependencias ni cambiar arquitectura. Todo se midió con builds de
> producción reales (`ng build`, `--stats-json`) y se contrastó con el metafile de esbuild.

## 1. Metodología

```powershell
# baseline (antes de los cambios) → salida aislada para no pisar www/
npm run build -- --output-path .perf-baseline --stats-json --progress=false
# después de los cambios
npm run build -- --output-path .perf-after --stats-json --progress=false
```

El `browser-stats.json` (metafile de esbuild) permite atribuir bytes por paquete y
ver el grafo de importaciones estáticas/dinámicas de cada chunk. Tamaños = bytes
**sin comprimir** (los que parsea el WebView); la columna *transfer* es lo que reporta
Angular (estimado con compresión).

## 2. Antes (baseline)

| Métrica | Valor |
| --- | --- |
| Initial total (raw) | **1.46 MB** |
| Initial total (transfer) | 263.93 kB |
| `main` | 1,043,458 B (1.04 MB) |
| `styles` | 62.05 kB |
| Chunks totales | 85 archivos JS/CSS / 2.24 MB |
| Build | 17.3 s |

Reparto del initial (`main`, 1019 kB):

| Paquete | Bytes en `main` | Nota |
| --- | --- | --- |
| `@ionic/core` | **942 kB** | todos los web components de Ionic |
| app (servicios/repos/páginas del shell) | 77 kB | |
| `@ionic/angular` | 66 kB | |
| `@angular/forms` | 43 kB | |
| ionicons (registry) | 17 kB | |

Chunks perezosos más pesados (no entran en el arranque):

| Chunk | Raw | Transfer | Contenido |
| --- | --- | --- | --- |
| jeep-sqlite-entry | 297.78 kB | 72.70 kB | sql.js/wa-sqlite, **solo web** (import dinámico) |
| chart.js (compartido) | 161 kB | 50.15 kB | chart.js + ng2-charts + @kurkle/color |
| partidos-page | 33.39 kB | 9.27 kB | + @angular/cdk virtual scroll |
| index-es2017 | 16.04 kB | 6.09 kB | |
| estadisticas-page | 9.79 kB | 2.60 kB | + chart.js (161 kB) cargado *antes* de pintar |
| camiseta-detalle-page | 8 kB | — | + chart.js (161 kB) cargado *antes* de pintar |

### Hallazgo principal del arranque

El initial está dominado por `@ionic/core` (942 kB de 1.46 MB). La causa es
`provideIonicAngular()`, que importa `initialize` desde el barrel
`@ionic/core/components` (registra **todos** los custom elements). Se probó con
esbuild aislado importar componentes por subpath (`@ionic/angular/ion-input`, etc.)
y el peso no baja (**566 kB vs 566 kB** con solo 3 componentes): `@ionic/core` no es
tree-shakeable. **No es una regresión de este código y no se puede arreglar sin
cambiar de framework**; se documenta como piso estructural. `ng2-charts/chart.js` y
`jeep-sqlite` ya estaban fuera del initial (chunks perezosos).

## 3. Cambios aplicados

### 3.1 chart.js / ng2-charts diferidos (mayor impacto en pantalla de gráficos)

Antes, abrir Estadísticas descargaba y ejecutaba **161 kB de chart.js antes del primer
render** (el chunk de chart era dependencia estática del chunk de la página). Ahora hay
un envoltorio `<app-bar-chart>` standalone que es el único punto que importa
`ng2-charts` + `core/charts/chart.setup`, y las páginas lo usan dentro de
`@defer (on viewport)`. Angular lo separa en un chunk que solo se pide cuando el
gráfico entra al viewport (con `@placeholder`/`@loading` para no dejar hueco).

- `src/app/shared/ui/bar-chart/bar-chart.component.ts` (**nuevo**): envoltorio mínimo
  (`canvas baseChart`) con `OnPush`, inputs `datos`/`opciones`/`tipo`.
- `src/app/features/estadisticas/estadisticas.page.ts`: ya no importa
  `BaseChartDirective` ni `core/charts/chart.setup`; usa `BarChartComponent`.
- `src/app/features/estadisticas/estadisticas.page.html`: `@defer (on viewport)`
  + `@placeholder`/`@loading`.
- `src/app/features/estadisticas/estadisticas.page.scss`: el alto pasó a
  `.grafico app-bar-chart` (230 px) + estilo del placeholder.
- `src/app/features/armario/camisetas/camiseta-detalle.page.ts|html|scss`: mismo
  tratamiento (gráfico dentro de `@defer (on viewport)`).
- `src/app/core/charts/chart.setup.ts`: **sin cambios**; ya registra solo lo que se
  usa (BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend).
- Solo Estadísticas y Detalle de camiseta grafican. Logros/Resumen/Carrera **no usan
  chart.js**, por lo que no había nada que diferir ahí.

### 3.2 `@defer` del selector de fotos (trabajo de cámara/FS fuera del primer render)

`PhotoPickerComponent` consulta fotos (SQLite) y crea URLs visibles (Filesystem) al
instanciarse. En 5 pantallas está al final del contenido; ahora se difiere:
`camiseta-detalle`, `cancha-detalle`, `equipo-detalle`, `partido-detalle`, `botin-form`.
La página pinta antes y el componente se monta al acercarse al viewport.

### 3.3 Listas y thumbnails

- `partidos.page.ts`, `equipos.page.ts`, `canchas.page.ts`, `camisetas.page.ts`,
  `botines.page.ts`: la lista se pinta **antes** de resolver thumbnails (antes se
  esperaba a `File`/`Filesystem` de todas las filas); los thumbs se anexan asincrónicamente.
  En `partidos` además se anexan sin bloquear el "cargar más".
- `partidos.page.scss`: `itemSize="96"` del `cdk-virtual-scroll-viewport` ahora
  coincide con `height: 96px` de cada `ion-item` (evita huecos/saltos al scrollear).
- `track` en `@for`: **ya estaba** en todas las listas (se verificó archivo por archivo);
  `*cdkVirtualFor` usa `trackBy` por `uuid`.
- `ion-img` en listas: Ionic ya lo carga con `IntersectionObserver` (lazy) y
  `decoding="async"` interno, así que no hace falta tocar las plantillas.

### 3.4 Imágenes estáticas

`decoding="async"` en los `<img>` estáticos (no bloquean el parseo del HTML):
`inicio`, `onboarding`, `lock`, `mas`, `not-found`, `resumen`. Los logos ya declaran
`width`/`height` (sin CLS).

### 3.5 Change detection, funciones en template y pipes

- `ChangeDetectionStrategy.OnPush`: ya estaba en **todas** las páginas/componentes
  (verificado); no se agregó ninguno.
- Se quitaron llamadas a métodos en plantillas:
  - `ajustes`: `formatear(bytes)` → pipe puro `| bytes` (`src/app/shared/pipes/bytes.pipe.ts`, nuevo).
  - `equipos`: `formato(equipo)` → `F{{ equipo.tipoFutbol }}`.
  - `cancha-detalle`: `horario(apertura, cierre)` → `computed` `horario()`.
  - `inicio`: `claseResultado(resultado)` → mapa `clasesResultado[...]`.
- Pipes existentes (`fechaPartido`, `resultadoPartido`, `dinero`, `bytes`) son puros
  (por defecto), así que no se recalculan en cada ciclo.

### 3.6 CSS

- No se agregaron selectores costosos. Los SCSS de páginas son chicos (máx. 2.34 kB,
  `inicio.page.scss`) y sin `:has`, `*`, `::ng-deep` ni `!important`; se revisó todo
  `src/app/**/*.scss`. No se tocó `src/global.scss` ni `src/theme/variables.scss` (del Lead).
- Presupuestos (`angular.json`): `initial` bajó de *warning 2 MB / error 5 MB* a
  *warning 1.6 MB / error 2 MB* (el real medido es ~1.49 MB) para detectar regresiones
  de arranque; `anyComponentStyle` se mantiene 2 kB/4 kB (ningún componente lo roza).

### 3.7 Corrección encontrada en el camino

- `partidos.page.html`: había un literal **backtick + n** (`\`n`) perdido dentro de
  `<ion-searchbar>` (quedaba como atributo basura). Corregido; el buscador ahora expone
  bien `aria-label`.

## 4. Después (post-cambios)

### 4.1 Build final (post-cambios)

```
Initial total   1.49 MB  (transfer 270.06 kB)   [build log]
main            1.14 MB
styles          62.05 kB
Lazy: jeep-sqlite-entry 297.78 kB · bar-chart-component 164.63 kB (50.10 kB transfer) · partidos-page 33.50 kB · estadisticas-page 10.30 kB
Build: 14.3 s
```

En `stats.json` (main + sus imports estáticos = initial real): **1369 kB → 1391 kB (+22 kB)**.
Ese +22 kB **no viene de task-3**: se atribuye a los cambios en paralelo de otros
teammates/Lead en el shell y la DB:

| Archivo (initial) | Antes | Después |
| --- | --- | --- |
| `src/app/core/db/database.service.ts` | 4 kB | 10 kB |
| `src/app/app.component.ts` | 1 kB | 4 kB |
| `src/app/core/db/schema.ts` | 13 kB | 14 kB |
| `src/app/core/db/repositories/partido.repository.ts` | 17 kB | 18 kB |
| `@angular/core` (código de framework arrastrado por esos cambios) | 173 kB | 189 kB |

**Task-3 no agregó ni un byte al initial**: chart.js/ng2-charts ya eran perezosos y
siguen fuera del arranque (ahora además diferidos al viewport).

### 4.2 Lo que se gana al abrir las pantallas que grafican

Archivos perezosos que el WebView debía descargar **antes del primer render** de la
página (closure estático del chunk de página, sin contar los chunks iniciales):

| Pantalla | Antes | Después | Ahorro |
| --- | --- | --- | --- |
| Estadísticas | **277 kB** (10 kB página + 37 + 20 + 18 + 28 + 4 + **161 kB chart.js**) | **118 kB** (sin chart.js) | **−159 kB** (chart: 50.10 kB de transfer) |
| Detalle de camiseta | **263 kB** (8 kB página + **161 kB chart.js** + 14 kB cámara/fotos + shared) | **66 kB** | **−197 kB** (incluye photo-picker diferido) |

Verificación en el metafile de esbuild:

- Antes: el chunk de chart.js era importado con `import-statement` (estático) por
  `estadisticas-page` y `camiseta-detalle-page` → se descargaba al abrir la página.
- Después: el chunk `bar-chart-component` tiene `entryPoint` propio y es importado con
  **`dynamic-import`** por ambas páginas, disparado por el `@defer (on viewport)`.
  ng2-charts sigue registrado solo dentro del envoltorio, así que no hay copias
  duplicadas ni en el arranque ni en las páginas.

### 4.3 Otros efectos medidos / verificables

| Cambio | Efecto |
| --- | --- |
| `@defer` de `PhotoPickerComponent` | pasa de chunk estático a chunk perezoso propio (4 kB) que se pide al llegar al final de la página; la consulta de fotos + creación de URLs ya no ocurre al abrir la pantalla |
| Listas con thumbnails | el render de la lista ya no espera N lecturas de `Filesystem`; los thumbs se anexan cuando resuelven (el spinner de carga desaparece antes) |
| `itemSize` ↔ `height` en partidos | el virtual scroll mide exacto cada fila (96 px), evitando saltos/blancos al scrollear |
| Presupuesto `initial` | warning 2 MB → **1.6 MB** / error 5 MB → **2 MB** (build actual: 1.49 MB, sin warning). Cualquier regresión de arranque > 7 % del tamaño actual ahora rompe el build. |


## 5. Verificación

| Comando | Resultado |
| --- | --- |
| `npm run build -- --output-path .perf-after --stats-json --progress=false` (aislado, sin tocar `www/`) | ✅ **OK** — bundle en **14.3 s**, sin warnings de budget, initial 1.49 MB, `bar-chart-component` perezoso (164.63 kB / 50.10 kB transfer) |
| `npm run test:ci` | ✅ **OK** — **16 archivos / 59 tests** pasaron (13.36 s) |
| `npm run build` sobre `www/` | ⚠️ bundle generado (15.6 s) pero **EBUSY** al copiar `src/assets/manifest.webmanifest`: se corrió en paralelo con el build del Lead sobre `www/`. **No es un error de código.** Por coordinación, la verificación/build final de `www/` y el sync a Android los hace el Lead; task-3 no vuelve a escribir `www/`. |

Notas de la verificación:

- El build de producción **no emite warnings** de presupuesto (`initial` 1.49 MB < warning 1.6 MB;
  ningún componente supera `anyComponentStyle` 2 kB).
- Para reproducir sin pisar `www/`:
  ```powershell
  npm run build -- --output-path .perf-after --stats-json --progress=false
  ```
  y analizar `.perf-after/browser-stats.json` (metafile de esbuild) con cualquier script que
  sume `outputs[*].inputs[*].bytesInOutput` por `outputs[*].imports[*].kind`.
- La suite de tests incluye `app.component.spec`, `tabs.page.spec`, guards, DB y migraciones;
  no hay tests de páginas, así que la verificación de plantillas es el build (AOT estricto).

## 6. Pendientes / fuera de alcance (task-3)

1. **Thumbnails por lote en la DB/FS** (`src/app/core/platform/thumbnail.service.ts`,
   core → no es scope de task-3): `primerasPorEntidad` + N llamadas a
   `PhotoService.urlVisible` con `Promise.all`. Ya no bloquea el render en las listas,
   pero conviene limitarlo a filas visibles (batch de ~10) o memoizarlo por página.
2. **Virtual scroll en las demás listas** (canchas, camisetas, botines, equipos,
   papelera, finanzas): hoy renderizan todas las filas. Requiere revisar alturas fijas
   por fila; papelera con muchas filas es el caso más pesado.
3. **Paginación por cursor** fuera de partidos: los repos ya aceptan `cursor`; las
   pantallas no lo explotan. Ojo: `core/db` es de task-2.
4. **Cache en memoria por pestaña** para no re-consultar al volver a un tab
   (`ionViewWillEnter` recarga siempre). Requiere invalidación explícita tras altas/bajas.
5. **Piso estructural de ~1.49 MB**: `provideIonicAngular` + `@ionic/core` no
   tree-shakeable. Si en el futuro se migra a Ionic "core-only" (custom elements sin
   wrapper Angular) o a un shell más chico, ahí sí baja el initial.
6. `jeep-sqlite`/sql.js (298 kB) solo se descarga en web (import dinámico verificado);
   no afecta Android. Conviene confirmarlo en el build final del APK.
