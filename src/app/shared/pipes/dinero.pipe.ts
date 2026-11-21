import { Pipe, PipeTransform } from '@angular/core';

import { formatearPesos } from '../../core/utils/dinero';

@Pipe({
  name: 'dinero',
})
export class DineroPipe implements PipeTransform {
  transform(centavos: number | null | undefined): string {
    return formatearPesos(centavos ?? 0);
  }
}
