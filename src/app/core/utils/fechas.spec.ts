import { describe, expect, it } from 'vitest';

import {
  aInputFechaHora,
  calcularDiaPartido,
  etiquetasMes,
  desdeInputFechaHora,
  esFechaValida,
  fechaHoraLocal,
  haceDiasIso,
  limitesTardeAtardecer,
  textoDiaPartido,
} from './fechas';

describe('utilidades de fechas', () => {
  it('convierte una fecha ISO a un valor de input local', () => {
    const iso = new Date(2026, 9, 20, 21, 30).toISOString();
    expect(aInputFechaHora(iso)).toBe('2026-10-20T21:30');
  });

  it('convierte el valor de un input a ISO UTC', () => {
    const iso = desdeInputFechaHora('2026-10-20T21:30');
    expect(iso.endsWith('Z')).toBe(true);
    expect(new Date(iso).getHours()).toBe(21);
  });

  it('normaliza fecha_hora del partido a hora local sin zona', () => {
    expect(fechaHoraLocal('2026-10-20T21:30')).toBe('2026-10-20T21:30');
    expect(fechaHoraLocal('2026-10-20 21:30:00')).toBe('2026-10-20T21:30');
    expect(fechaHoraLocal('2026-10-20')).toBe('2026-10-20T00:00');
    const utc = new Date(2026, 9, 20, 21, 30).toISOString();
    expect(fechaHoraLocal(utc)).toBe('2026-10-20T21:30');
    expect(fechaHoraLocal('basura')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it('calcula una fecha de corte hacia atras', () => {
    const corte = new Date(haceDiasIso(30)).getTime();
    const esperado = Date.now() - 30 * 86_400_000;
    expect(Math.abs(corte - esperado)).toBeLessThan(1000);
  });

  it('detecta fechas invalidas', () => {
    expect(esFechaValida('2026-10-20T21:30')).toBe(true);
    expect(esFechaValida('no-es-fecha')).toBe(false);
  });

  it('calcula la franja horaria segun la hora del partido', () => {
    const fecha = (hora: number, mes = 10): string =>
      new Date(2026, mes - 1, 25, hora, 30).toISOString();

    expect(calcularDiaPartido(fecha(3))).toBe(1);
    expect(calcularDiaPartido(fecha(8))).toBe(2);
    expect(calcularDiaPartido(fecha(13))).toBe(3);
    expect(calcularDiaPartido(fecha(16))).toBe(4);
    expect(calcularDiaPartido(fecha(19))).toBe(5);
    expect(calcularDiaPartido(fecha(21))).toBe(6);
  });

  it('ajusta tarde y atardecer segun el mes', () => {
    expect(limitesTardeAtardecer(6)).toEqual({ tardeFin: 17, atardecerFin: 19 });
    expect(limitesTardeAtardecer(10)).toEqual({ tardeFin: 18, atardecerFin: 20 });
    expect(limitesTardeAtardecer(12)).toEqual({ tardeFin: 19, atardecerFin: 21 });
    expect(textoDiaPartido(6)).toBe('Noche');
    expect(textoDiaPartido(0)).toBe('Sin definir');
  });

  it('devuelve sin definir para una fecha invalida', () => {
    expect(calcularDiaPartido('no-es-fecha')).toBe(0);
  });
});

describe('etiquetasMes', () => {
  it('muestra el mes corto y agrega el año solo si hay más de uno', () => {
    expect(etiquetasMes(['2026-01', '2026-11'])).toEqual(['ene', 'nov']);
    expect(etiquetasMes(['2025-12', '2026-01'])).toEqual(['dic 25', 'ene 26']);
  });
});
