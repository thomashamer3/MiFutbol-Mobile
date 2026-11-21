import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ChartData, ChartOptions } from 'chart.js';
import { BaseChartDirective } from 'ng2-charts';

import { aplicarColoresDelTema } from '../../../core/charts/chart.setup';

/**
 * Envoltorio mínimo de ng2-charts.
 *
 * Existe para que chart.js + ng2-charts vivan en un chunk propio, cargado de
 * forma diferida con `@defer (on viewport)` desde las páginas que grafican
 * (estadísticas y detalle de camiseta). Así la página pinta su UI sin esperar
 * los ~160 kB de chart.js.
 *
 * El registrado de escalas/controladores vive en core/charts/chart.setup.ts
 * (solo Bar: BarController, BarElement, CategoryScale, LinearScale, Tooltip,
 * Legend), por lo que no se registra ninguna escala que no se use.
 */
@Component({
  selector: 'app-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BaseChartDirective],
  template: `<canvas baseChart [type]="tipo()" [data]="datos()" [options]="opciones()"></canvas>`,
  styles: `
    :host {
      display: block;
      position: relative;
      height: 100%;
      min-height: 0;
    }

    canvas {
      display: block;
      width: 100% !important;
      height: 100% !important;
    }
  `,
})
export class BarChartComponent {
  readonly datos = input.required<ChartData<'bar'>>();
  readonly opciones = input.required<ChartOptions<'bar'>>();
  readonly tipo = input<'bar'>('bar');

  constructor() {
    // Antes de que baseChart cree el gráfico: el tema pudo cambiar desde el último.
    aplicarColoresDelTema();
  }
}
