import { Pipe, PipeTransform } from '@angular/core';
import { format, isValid, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

@Pipe({
  name: 'fechaPartido',
})
export class FechaPartidoPipe implements PipeTransform {
  transform(valor: string | null | undefined, formato = "d 'de' MMM yyyy · HH:mm"): string {
    if (!valor) {
      return '';
    }
    const fecha = parseISO(valor);
    return isValid(fecha) ? format(fecha, formato, { locale: es }) : '';
  }
}
