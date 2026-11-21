import { Pipe, PipeTransform } from '@angular/core';

const FORMATOS = new Map<number, Intl.NumberFormat>();

/** Número con coma decimal es-AR ("2,66"); sin decimales de relleno. */
@Pipe({ name: 'numero' })
export class NumeroPipe implements PipeTransform {
  transform(valor: number | string | null | undefined, maxDecimales = 2): string {
    const numero = typeof valor === 'string' ? Number(valor) : valor;
    if (numero === null || numero === undefined || !Number.isFinite(numero)) {
      return typeof valor === 'string' ? valor : '';
    }
    let formato = FORMATOS.get(maxDecimales);
    if (!formato) {
      formato = new Intl.NumberFormat('es-AR', { maximumFractionDigits: maxDecimales });
      FORMATOS.set(maxDecimales, formato);
    }
    return formato.format(numero);
  }
}
