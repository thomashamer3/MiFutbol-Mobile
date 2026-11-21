import { Injectable, computed, signal } from '@angular/core';

export interface MarcaDiagnostico {
  nombre: string;
  milisegundos: number;
}

@Injectable({ providedIn: 'root' })
export class DiagnosticsService {
  private readonly inicio = performance.now();
  private readonly marcasSignal = signal<Record<string, number>>({});

  readonly marcas = this.marcasSignal.asReadonly();
  readonly lista = computed<MarcaDiagnostico[]>(() =>
    Object.entries(this.marcasSignal()).map(([nombre, milisegundos]) => ({
      nombre,
      milisegundos,
    })),
  );

  marcar(nombre: string): void {
    const valor = Math.round(performance.now() - this.inicio);
    this.marcasSignal.update((marcas) => ({ ...marcas, [nombre]: valor }));
  }
}
