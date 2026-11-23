# Pulido visual 2026-11 (/impeccable polish)

**Objetivo:** pulir el diseño actual sin cambiar la identidad (verde de marca, acentos dorado/azul, tarjetas redondeadas, fuente del sistema). Elegido por el usuario: "Pulir lo actual".
**Restricción:** sin commits (pedido previo del usuario en esta sesión). Sin PRODUCT.md/DESIGN.md: el código es la autoridad visual.
**Checks:** `npm run test:ci`, `npx ng lint`, `npx ng build`, verificación visual en navegador (393 px y 360 px, claro y oscuro) con datos de prueba importados.
**Ruta:** inline. Disparador de writer (2+ archivos) presente, pero el trabajo es un bucle editar → mirar el render; delegarlo corta la verificación visual. Se registra la excepción.

## Hallazgos (evidencia: capturas con 28 partidos importados)
- [x] T1 Global: el selector (ion-segment) no rellena la opción activa: las variables estaban en `ion-segment` y el botón md las pisa. Pasar a `ion-segment-button`.
- [x] T2 Global: `ion-header` md con sombra Material pesada; el sistema es plano/suave → línea fina.
- [x] T3 Decimales con punto ("2.66", "6.8/10") → formato es-AR con coma (Inicio y Estadísticas).
- [x] T4 Inicio: tarjeta huérfana (Promedio) + fila "Victorias 69%" redundante → una fila con dos métricas; accesos rápidos en 3 columnas.
- [x] T5 Detalle: "Sin fotos0 / 3" (texto pegado), título truncado, tarjetas anidadas con el mismo ícono, clima con "— °C" sin datos.
- [x] T6 Estadísticas: meses "2026-01" rotados → "ene", "feb"…
- [x] T7 Armario: camiseta sin foto = bloque gris vacío → ícono.
- [x] T8 Badge de sincronización en rojo (error) para un estado normal → color neutro de marca.
- [x] V Verificación final.

## Progreso
- T1 `ion-segment-button`: `--background-checked` marca + texto blanco (oscuro: texto #0e1a09); indicador transparente.
- T2 `ion-header.header-md` sin sombra, con línea `--mf-border`; `:root ion-searchbar` sin sombra md, con borde fino.
- T3 `shared/pipes/numero.pipe.ts` (es-AR, cacheado) + spec; `app-stat-card` formatea y acepta `sufijo` ("%", "/10"); listas de estadísticas con `| numero`.
- T4 Inicio: 4 métricas 2×2 (4 columnas ≥640px) + fila `dl.indicadores` (Promedio G+A · % Victorias); rival en color de texto; "Ver detalle" alineado; accesos en 3 columnas.
- T5 Detalle: back sin texto + "Editar" clear (título completo); datos como filas planas con línea fina, sin íconos repetidos; clima sin mediciones oculta "— °C" (`tieneMedicion`); acciones 2 columnas y Eliminar en clear; photo-picker: contador en su propia línea.
- T6 `etiquetasMes` en `core/utils/fechas.ts` (+test): "ene"…; con varios años "ene 26". Barras con radio 4 y grosor máximo 18; sin grilla vertical ni rotación.
- T7 Camiseta sin foto: fondo `--mf-surface-3` (o su color) con ícono de camiseta en un círculo.
- T8 Badge de sincronización `primary` (tabs y Más).
- Extra (hallazgo en verificación): texto de VICTORIA/EMPATE/DERROTA tenía 2,8–3,6:1 sobre su fondo suave → tokens `--mf-*-ink` (≥4,7:1) en claro; en oscuro iguales al tono base (6,2–7,3:1).
- V: 116 tests en verde (24 archivos), lint limpio, build OK (initial 1,47 MB). Navegador 393/360 px, claro/oscuro, 28 partidos importados: 0 errores ni warnings de consola.

**Pendiente / no tocado:** el centrado vertical de Inicio deja aire arriba en pantallas muy altas (pedido previo del usuario: centrar).
**Siguiente paso:** probarlo en el teléfono (APK nuevo) y, si se quiere seguir, `/impeccable init` para dejar PRODUCT.md/DESIGN.md.

## Segunda pasada (Impeccable v4.10.0)
- Hecho: Recordatorios (acciones con ícono, título ya no se parte), márgenes de listas directas en ion-content, back button solo flecha en toda la app, Editar en clear (cancha/camiseta/equipo), footer del formulario de partido en 2 columnas, lesiones con fecha sin hora y estado en Title Case, Carrera ('Historial', oculta 'Sin datos · Sin datos'). 116 tests, lint y build OK. Sin verificación visual de esta tanda.
- Hecho (cierre): Resumen para compartir con `NumeroPipe` ('2,66'); Ajustes h3 0,9rem/650 bajo el h2 de 1rem; gráfico de camiseta con `etiquetasMes`, radio 4, grosor máx. 28, sin grilla vertical; Finanzas: selector de mes con `--padding-start/end: 1rem` y editor de presupuesto apilado ≤480px. Verificado en navegador (393 claro, 360 oscuro) incluida la tanda anterior; 116 tests, lint y build OK (initial 1,47 MB).
- Hecho (final): detalle de camiseta con ícono de camiseta en el cuadro de color y título 'Detalle de camiseta'; fotos del detalle de partido dentro de un `.panel` y antes de las acciones (Eliminar queda último); photo-picker sin margen superior dentro de `.panel` (`:host-context`). Verificado 393 claro / 360 oscuro. 116 tests, lint, build OK. APK debug regenerado (android/app/build/outputs/apk/debug/app-debug.apk, 2026-11-22 16:44).
