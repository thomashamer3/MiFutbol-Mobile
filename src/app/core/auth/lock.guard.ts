import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { DatabaseService } from '../db/database.service';
import { LockService } from './lock.service';

/**
 * Nunca debe rechazar: si la base de datos no está disponible, dejamos entrar a
 * la app (las páginas muestran su propio estado de error) en lugar de dejar el
 * router vacío con una pantalla en blanco.
 */
export const lockGuard: CanActivateFn = async () => {
  const database = inject(DatabaseService);
  const lock = inject(LockService);
  const router = inject(Router);

  try {
    await database.inicializar();
    await lock.inicializar();
  } catch {
    return true;
  }

  try {
    if (!lock.configurada() || lock.desbloqueado()) {
      return true;
    }
    return router.createUrlTree(['/lock']);
  } catch {
    return true;
  }
};
