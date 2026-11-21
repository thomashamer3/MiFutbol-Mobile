import { Injectable, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

export type Tema = 'claro' | 'oscuro' | 'sistema';

const CLAVE_TEMA = 'tema';
const CONSULTA_OSCURO = '(prefers-color-scheme: dark)';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly temaActual = signal<Tema>('sistema');
  private readonly consulta = window.matchMedia(CONSULTA_OSCURO);

  readonly tema = this.temaActual.asReadonly();

  constructor() {
    this.consulta.addEventListener('change', this.aplicarTemaDelSistema);
  }

  async inicializar(): Promise<void> {
    try {
      const { value } = await Preferences.get({ key: CLAVE_TEMA });
      if (value === 'claro' || value === 'oscuro' || value === 'sistema') {
        this.temaActual.set(value);
      }
    } catch {
      this.temaActual.set('sistema');
    }
    this.aplicar();
  }

  async cambiarTema(tema: Tema): Promise<void> {
    this.temaActual.set(tema);
    this.aplicar();
    await Preferences.set({ key: CLAVE_TEMA, value: tema }).catch(() => undefined);
  }

  private readonly aplicarTemaDelSistema = (): void => {
    if (this.temaActual() === 'sistema') {
      this.aplicar();
    }
  };

  private aplicar(): void {
    const oscuro =
      this.temaActual() === 'oscuro' ||
      (this.temaActual() === 'sistema' && this.consulta.matches);
    document.documentElement.classList.toggle('dark', oscuro);
  }
}
