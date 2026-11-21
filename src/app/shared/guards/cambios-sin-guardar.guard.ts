import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

import { TEXTOS } from '../../core/i18n/textos';
import { FeedbackService } from '../ui/feedback.service';

/** Un formulario expone `form.dirty` o, si necesita otra regla, `tieneCambios()`. */
export interface ConCambiosSinGuardar {
  form?: { dirty: boolean };
  tieneCambios?: () => boolean;
}

/** Pestaña de una URL `/tabs/<pestaña>/...`. */
const pestana = (url: string): string => url.split(/[/?#]/)[2] ?? '';

export const cambiosSinGuardarGuard: CanDeactivateFn<ConCambiosSinGuardar> = (
  componente,
  _ruta,
  estadoActual,
  estadoSiguiente,
) => {
  const sucio = componente?.tieneCambios?.() ?? componente?.form?.dirty ?? false;
  if (!sucio) {
    return true;
  }
  // Ionic conserva la pila de cada pestaña: cambiar de pestaña no descarta el formulario.
  if (estadoSiguiente && pestana(estadoSiguiente.url) !== pestana(estadoActual.url)) {
    return true;
  }
  return inject(FeedbackService).confirmar(
    TEXTOS.comun.cambiosSinGuardar,
    '',
    TEXTOS.comun.salir,
  );
};
