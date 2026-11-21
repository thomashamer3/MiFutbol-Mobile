import { Pipe, PipeTransform } from '@angular/core';

const RESULTADOS: Record<number, string> = {
  0: 'Sin definir',
  1: 'Victoria',
  2: 'Empate',
  3: 'Derrota',
};

@Pipe({
  name: 'resultadoPartido',
})
export class ResultadoPartidoPipe implements PipeTransform {
  transform(resultado: number | null | undefined): string {
    if (resultado === null || resultado === undefined) {
      return RESULTADOS[0];
    }
    return RESULTADOS[resultado] ?? RESULTADOS[0];
  }
}
