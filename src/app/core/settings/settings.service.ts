import { Injectable, inject } from '@angular/core';

import { DatabaseService } from '../db/database.service';
import { Fila } from '../db/mappers';

export const CLAVE_ONBOARDING = 'onboarding_completado';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly db = inject(DatabaseService);

  async obtener(clave: string): Promise<string | null> {
    const filas = await this.db.consultar<Fila>(
      'SELECT valor FROM settings WHERE clave = ? LIMIT 1;',
      [clave],
    );
    const valor = filas[0]?.['valor'];
    return typeof valor === 'string' ? valor : null;
  }

  async guardar(clave: string, valor: string): Promise<void> {
    await this.db.ejecutar(
      `INSERT INTO settings (clave, valor) VALUES (?, ?)
       ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor;`,
      [clave, valor],
    );
  }

  async eliminar(clave: string): Promise<void> {
    await this.db.ejecutar('DELETE FROM settings WHERE clave = ?;', [clave]);
  }

  async onboardingCompletado(): Promise<boolean> {
    return (await this.obtener(CLAVE_ONBOARDING)) === '1';
  }

  async marcarOnboardingCompletado(): Promise<void> {
    await this.guardar(CLAVE_ONBOARDING, '1');
  }
}
