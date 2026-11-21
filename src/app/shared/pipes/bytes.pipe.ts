import { Pipe, PipeTransform } from '@angular/core';

import { formatearBytes } from '../../core/utils/bytes';

/** Formatea bytes a una etiqueta legible (KB/MB). Puro: se recalcula solo si cambia la entrada. */
@Pipe({
  name: 'bytes',
})
export class BytesPipe implements PipeTransform {
  transform(bytes: number | null | undefined): string {
    return formatearBytes(bytes ?? 0);
  }
}
