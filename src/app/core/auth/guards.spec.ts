import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { lockGuard } from './lock.guard';
import { onboardingGuard } from './onboarding.guard';
import { LockService } from './lock.service';
import { DatabaseService } from '../db/database.service';
import { SettingsService } from '../settings/settings.service';

const RUTA = undefined as unknown as ActivatedRouteSnapshot;
const ESTADO = undefined as unknown as RouterStateSnapshot;

type Guarda = (ruta: never, estado: never) => unknown;

interface DbParcial {
  inicializar?: () => Promise<void>;
  estado?: () => string;
}

interface LockParcial {
  inicializar?: () => Promise<void>;
  configurada?: () => boolean;
  desbloqueado?: () => boolean;
}

interface SettingsParcial {
  onboardingCompletado?: () => Promise<boolean>;
}

function ejecutar(guard: Guarda): Promise<boolean | UrlTree> {
  return Promise.resolve(
    TestBed.runInInjectionContext(() => guard(RUTA as never, ESTADO as never)),
  ) as Promise<boolean | UrlTree>;
}

function preparar(opciones: {
  db: DbParcial;
  lock?: LockParcial;
  settings?: SettingsParcial;
  createUrlTree?: ReturnType<typeof vi.fn>;
}): void {
  const createUrlTree = opciones.createUrlTree ?? vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: DatabaseService, useValue: opciones.db },
      { provide: Router, useValue: { createUrlTree } },
      {
        provide: LockService,
        useValue: {
          inicializar: vi.fn().mockResolvedValue(undefined),
          configurada: () => false,
          desbloqueado: () => true,
          ...opciones.lock,
        },
      },
      {
        provide: SettingsService,
        useValue: {
          onboardingCompletado: vi.fn().mockResolvedValue(true),
          ...opciones.settings,
        },
      },
    ],
  });
}

const dbCerrada: DbParcial = {
  inicializar: vi.fn().mockRejectedValue(new Error('DB caída')),
  estado: () => 'error',
};

const dbAbierta: DbParcial = {
  inicializar: vi.fn().mockResolvedValue(undefined),
  estado: () => 'abierta',
};

describe('guards de arranque', () => {
  it('lockGuard deja pasar cuando la base de datos no puede abrirse', async () => {
    preparar({ db: dbCerrada });

    await expect(ejecutar(lockGuard as Guarda)).resolves.toBe(true);
  });

  it('lockGuard deja pasar cuando LockService falla (nunca rechaza)', async () => {
    preparar({
      db: dbAbierta,
      lock: { inicializar: vi.fn().mockRejectedValue(new Error('sin perfiles')) },
    });

    await expect(ejecutar(lockGuard as Guarda)).resolves.toBe(true);
  });

  it('lockGuard redirige a /lock cuando hay contraseña configurada', async () => {
    const createUrlTree = vi.fn((comandos: unknown[]) => comandos);
    preparar({
      db: dbAbierta,
      lock: { configurada: () => true, desbloqueado: () => false },
      createUrlTree,
    });

    await expect(ejecutar(lockGuard as Guarda)).resolves.toEqual(['/lock']);
    expect(createUrlTree).toHaveBeenCalledWith(['/lock']);
  });

  it('onboardingGuard deja pasar cuando la base de datos no está abierta', async () => {
    preparar({ db: dbCerrada });

    await expect(ejecutar(onboardingGuard as Guarda)).resolves.toBe(true);
  });

  it('onboardingGuard deja pasar si leer settings falla', async () => {
    preparar({
      db: dbAbierta,
      settings: { onboardingCompletado: vi.fn().mockRejectedValue(new Error('sin tabla')) },
    });

    await expect(ejecutar(onboardingGuard as Guarda)).resolves.toBe(true);
  });

  it('onboardingGuard redirige a /onboarding cuando todavía no se completó', async () => {
    const createUrlTree = vi.fn((comandos: unknown[]) => comandos);
    preparar({
      db: dbAbierta,
      settings: { onboardingCompletado: vi.fn().mockResolvedValue(false) },
      createUrlTree,
    });

    await expect(ejecutar(onboardingGuard as Guarda)).resolves.toEqual(['/onboarding']);
  });
});
