import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { DatabaseService } from '../db/database.service';
import { SettingsService } from '../settings/settings.service';

/**
 * Igual que lockGuard: un fallo de la base de datos no debe bloquear el arranque.
 * Si la DB no está abierta dejamos pasar para que la UI muestre el problema.
 */
export const onboardingGuard: CanActivateFn = async () => {
  const database = inject(DatabaseService);
  const settings = inject(SettingsService);
  const router = inject(Router);

  try {
    await database.inicializar();
  } catch {
    return true;
  }

  if (database.estado() !== 'abierta') {
    return true;
  }

  try {
    if (await settings.onboardingCompletado()) {
      return true;
    }
    return router.createUrlTree(['/onboarding']);
  } catch {
    return true;
  }
};
