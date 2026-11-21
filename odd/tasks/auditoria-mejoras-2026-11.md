# Auditoría 2026-11: mejoras de rendimiento, flujo y visual

**Objetivo:** aplicar todas las mejoras de la auditoría del 2026-11-21 (datos/sync, UI, flujo, visual).
**Restricción del usuario:** NO hacer commits. Correr todos los tests necesarios.
**TDD:** desactivado (sin configuración de proyecto). Checks: `npm run test:ci` (vitest), `npx ng lint`, `npx ng build`.
**Línea base:** 20 archivos / 84 tests en verde; lint limpio; initial 1,46 MB (main 1,12 MB).
**Entrega:** sin commits, por pedido del usuario (anula el commit por tarea de ODD). La entrega queda en manos del usuario.

## Tareas (ruta: delegada; disparador: 2+ archivos no triviales por flujo de trabajo)

- [x] W1 Núcleo DB/almacenamiento: database.service (cola de exclusión, escrituras solo si changes>0, ejecutarLote, quitar mmap), schema (trigger FTS por columnas, eliminar índices redundantes, índices NOCASE), maintenance (transacción + borrar archivos de fotos), backup (base64 por bloques, bytes, restore por lotes), import (transacción global), app.component (servicios de fondo diferidos)
- [x] W2 Sync/repositorios/fotos: marcarHecho→DELETE + limpieza, conflicto encola un uuid, cola tolerante a errores + tandas, cursores por entidad, paginación de PocketBase, cursor por página, transacción por página, inicializar con Promise.all, partido.repository (COLUMNAS_LISTADO, row values, actualizar sin consultas extra), stats (racha única, Promise.all), camiseta (bug usoPorMes, actualizar en transacción), thumbnail (recortar antes de leer), photo (calidad, un solo canvas, revokeObjectURL)
- [x] W3 Páginas de partidos/estadísticas/inicio/detalles/formularios: ionViewWillEnter en los detalles y estadísticas, autoguardado con dirty, refresco silencioso, infinite scroll, refresher, reintentar, formulario de partido (accordion, ion-range, toggle de arquero, errores en el campo, seleccionar al enfocar), canDeactivate, retorno ?volver=, tags computed, favorito sin recargar, try/catch, colores de gráficos según el tema, calendario, rutas (canDeactivate, redirect de armario)
- [x] W4 Listas/compartido/visual: back buttons, refresher, spinner solo en la primera carga, búsqueda con ionInput+debounce, reintentar, estados vacíos unificados, padding del FAB, contraste, tabs, segmentos, viewport, autoSave, aria, toasts, Chart.defaults, tema solo en Ajustes, confirmación de importación, preloading, segmento camisetas/botines
- [x] W5 Medir la migración a @ionic/angular/standalone (después de W1-W4)
- [x] V Verificación final: tests + lint + build

## Progreso / evidencia
- W1 (delegada): 65 tests de db/storage/app en verde. Cola de exclusión, migración V4 (trigger FTS con UPDATE OF, índices redundantes borrados, NOCASE, limpieza de sync_dirty 'hecho'), ejecutarLote, purga en transacción con borrado de archivos, importación en transacción con SAVEPOINT, base64 por bloques, servicios de fondo diferidos.
- W2 (delegada): 13 tests de sync + 22 de repositorios en verde. marcarHecho→DELETE (bug), reencolarUuid, cola tolerante en tandas de 4, cursor compuesto con skipTotal/perPage 200, cursor por página en transacción, cursores por entidad, COLUMNAS_LISTADO, row values, usoPorMes DESC (bug), recompresión de fotos con calidad/100 (bug encontrado).
- W3 (delegada): ionViewWillEnter en detalles y estadísticas, recarga condicionada a db.escrituras, autoguardado con dirty, infinite scroll, refresher, acordeón + ion-range + toggle de arquero, guard cambiosSinGuardar (+4 tests), ?volver=, redirect de armario.
- W4 (delegada): back buttons, spinner solo en la primera carga, ionInput+debounce, reintentar, mf-empty unificado, ancla de toasts, padding del FAB, contraste #5f6b59, segmentos 44px, viewport con zoom, sin autoSave, Chart.defaults según el tema, a11y del photo-picker, confirmación de importación, preloading.
- Padre (inline): guard + markAsPristine en los formularios de botín/lesión/finanza/recordatorio, back button de calendario, textos locales movidos a TEXTOS, borrada armario.page (sin uso).
- Padre (inline, 2.ª pasada): filtro Borradores (repo `soloBorradores` + test, segmento en Partidos, `?filtro=borradores`) y acceso rápido a Borradores en Inicio.
- No aplicado, con justificación: `CALIDAD_CAMARA = 90` de getPhoto se mantiene; la foto siempre se recomprime a 75 en el canvas, así que bajar la cámara a 75 no ahorra pasadas y degrada el origen. Solo reduciría el base64 que cruza el puente.
- W5: no aplica. En Ionic 9, `@ionic/angular` ya es la variante standalone tree-shakeable (la de lazy-load es `@ionic/angular/lazy`). Experimento revertido; build idéntico.
- V: `npm run test:ci` → 23 archivos / 112 tests en verde (base: 84). `ng lint` → limpio. `ng build` → OK, initial 1,46 MB (sin cambios relevantes).
- Riesgos abiertos: la cola de la DB no aísla escrituras ajenas que llegan con una transacción ya abierta (shortcut documentado); ROLLBACK TO en SQLCipher de Android sin probar en dispositivo; nada probado en dispositivo/navegador.
- Sin commits (pedido del usuario).

## Seguimiento (2026-11-21, pedido "Haz las 3"; ruta: inline, 1-3 archivos por punto)
- [x] F1 Atajo Borradores: el segmento llama a `elegirFiltro`, que quita `?filtro` de la URL (replaceUrl), así el link de Inicio vuelve a emitir. Verificado en navegador: Borradores → Todos (URL limpia) → Inicio → Borradores = seleccionado.
- [x] F2 `DatabaseService.transaccionAislada(trabajo(con))`: ejecutor propio (`Object.create(db)` con `enTransaccion`) y `con(servicio)` que copia el grafo de servicios que llega a la base (recursivo). Las llamadas ajenas esperan la cola y sobreviven al rollback. Migradas: importación (`con(this).importarDatos`), restauración de backup y purga de papelera. Test nuevo (incluye un servicio a 2 niveles). Límite: una llamada a la base compartida hecha desde dentro del trabajo se colgaría; todo debe pasar por `con`. `transaccion()` común conserva el comportamiento anterior.
- [x] F3 Prueba en navegador (ng serve, 360 y 393 px, Playwright): onboarding, Inicio, Partidos, ?volver= de cancha/camiseta, formulario (acordeón, ion-range), guardar → detalle sin aviso de cambios, editar → detalle con datos nuevos, estadísticas actualizadas, modo oscuro, datos persistidos tras recargar. 0 errores/warnings de consola. Hallazgo arreglado: el segmento de 4 opciones cortaba "FAVOR…"/"BORR…" → `ion-segment-button` sin mayúsculas/tracking y padding 0.4rem (global.scss).
- V: 113 tests en verde, lint limpio, ngc OK, build OK (initial 1,46 MB).

**Siguiente paso:** probar en el dispositivo (sync contra PocketBase real, importación/restauración en Android con SQLCipher).
