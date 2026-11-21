import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FeedbackService } from '../ui/feedback.service';
import { ConCambiosSinGuardar, cambiosSinGuardarGuard } from './cambios-sin-guardar.guard';

const RUTA = undefined as unknown as ActivatedRouteSnapshot;
const estado = (url: string): RouterStateSnapshot => ({ url }) as RouterStateSnapshot;

describe('cambiosSinGuardarGuard', () => {
  const confirmar = vi.fn<() => Promise<boolean>>();

  beforeEach(() => {
    confirmar.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: FeedbackService, useValue: { confirmar } }],
    });
  });

  function ejecutar(
    componente: ConCambiosSinGuardar,
    desde = '/tabs/partidos/nuevo',
    hacia = '/tabs/partidos',
  ): unknown {
    return TestBed.runInInjectionContext(() =>
      cambiosSinGuardarGuard(componente, RUTA, estado(desde), estado(hacia)),
    );
  }

  it('deja salir sin preguntar si el formulario no cambió', () => {
    expect(ejecutar({ form: { dirty: false } })).toBe(true);
    expect(ejecutar({})).toBe(true);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('pregunta si el formulario tiene cambios y respeta la respuesta', async () => {
    confirmar.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(ejecutar({ form: { dirty: true } })).resolves.toBe(false);
    await expect(ejecutar({ form: { dirty: true } })).resolves.toBe(true);
    expect(confirmar).toHaveBeenCalledTimes(2);
  });

  it('prioriza tieneCambios() sobre form.dirty', () => {
    expect(ejecutar({ form: { dirty: true }, tieneCambios: () => false })).toBe(true);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('no pregunta al cambiar de pestaña porque Ionic conserva la vista', () => {
    expect(ejecutar({ form: { dirty: true } }, '/tabs/partidos/nuevo', '/tabs/inicio')).toBe(true);
    expect(confirmar).not.toHaveBeenCalled();
  });
});
