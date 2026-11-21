import { describe, expect, it } from 'vitest';

import { aCentavos, aPesos, formatearPesos } from './dinero';

describe('utilidades de dinero', () => {
  it('convierte pesos a centavos sin errores de punto flotante', () => {
    expect(aCentavos(1500)).toBe(150000);
    expect(aCentavos('1500,50')).toBe(150050);
    expect(aCentavos('1500.25')).toBe(150025);
    expect(aCentavos(null)).toBe(0);
  });

  it('convierte centavos a pesos', () => {
    expect(aPesos(150050)).toBe(1500.5);
  });

  it('formatea moneda argentina', () => {
    expect(formatearPesos(150000)).toContain('1.500');
  });
});
