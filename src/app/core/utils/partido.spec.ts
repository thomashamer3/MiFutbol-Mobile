import { describe, expect, it } from 'vitest';

import {
  diferenciaFirmada,
  resultadoDesdeMarcador,
  valorEnteroEscala,
} from './partido';

describe('utilidades de partido', () => {
  it('deriva el resultado desde el marcador', () => {
    expect(resultadoDesdeMarcador(3, 1)).toBe(1);
    expect(resultadoDesdeMarcador(2, 2)).toBe(2);
    expect(resultadoDesdeMarcador(0, 4)).toBe(3);
  });

  it('firma la diferencia segun el resultado', () => {
    expect(diferenciaFirmada(1, 5)).toBe(5);
    expect(diferenciaFirmada(3, 5)).toBe(-5);
    expect(diferenciaFirmada(2, 5)).toBe(0);
    expect(diferenciaFirmada(0, 5)).toBe(0);
  });

  it('normaliza la escala de 1 a 10 con enteros', () => {
    expect(valorEnteroEscala(6.4)).toBe(6);
    expect(valorEnteroEscala(0)).toBe(5);
    expect(valorEnteroEscala(12)).toBe(10);
    expect(valorEnteroEscala('8')).toBe(8);
    expect(valorEnteroEscala(undefined)).toBe(5);
  });
});
