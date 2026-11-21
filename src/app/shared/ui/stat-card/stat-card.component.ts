import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { NumeroPipe } from '../../pipes/numero.pipe';

@Component({
  selector: 'app-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NumeroPipe],
  template: `
    <article class="mf-stat" [class.mf-stat--accent]="acento()">
      <span class="mf-stat__valor">{{ valor() | numero }}{{ sufijo() }}</span>
      <span class="mf-stat__etiqueta">{{ etiqueta() }}</span>
    </article>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class StatCardComponent {
  readonly valor = input.required<string | number>();
  readonly etiqueta = input.required<string>();
  readonly acento = input(false);
  /** Unidad pegada al valor ya formateado: "%", "/10". */
  readonly sufijo = input('');
}
