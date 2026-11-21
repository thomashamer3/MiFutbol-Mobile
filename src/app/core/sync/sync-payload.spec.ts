import { describe, expect, it } from 'vitest';

import {
  codigoResultado,
  codigoTipoPartido,
  normalizarPayloadRemoto,
  payloadEntidadParaEscritorio,
  payloadParaEscritorio,
} from './sync-payload';

describe('normalizarPayloadRemoto', () => {
  it('convierte las columnas del escritorio a camelCase', () => {
    const payload = normalizarPayloadRemoto({
      fecha_hora: '2026-10-20T12:00:00',
      goles_equipo: 3,
      goles_rival: 1,
      rendimiento_general: 8,
      cancha_nombre: 'Cancha Test',
      camiseta_nombre: 'Titular',
    });

    expect(payload).toMatchObject({
      fechaHora: '2026-10-20T12:00:00',
      golesEquipo: 3,
      golesRival: 1,
      rendimientoGeneral: 8,
      canchaNombre: 'Cancha Test',
      camisetaNombre: 'Titular',
    });
  });

  it('traduce los enums de texto del escritorio', () => {
    expect(normalizarPayloadRemoto({ resultado: 'Victoria', tipo_partido: 'Torneo' })).toMatchObject({
      resultado: 1,
      tipoPartido: 2,
    });
    expect(normalizarPayloadRemoto({ resultado: 'Empate', tipo_partido: 'Entrenamiento' })).toMatchObject({
      resultado: 2,
      tipoPartido: 3,
    });
    expect(normalizarPayloadRemoto({ resultado: 'Derrota', tipo_partido: 'Amistoso' })).toMatchObject({
      resultado: 3,
      tipoPartido: 1,
    });
  });

  it('acepta payload serializado y descarta valores inválidos', () => {
    expect(normalizarPayloadRemoto('{"goles_equipo":2}')).toEqual({ golesEquipo: 2 });
    expect(normalizarPayloadRemoto('no es json')).toEqual({});
    expect(normalizarPayloadRemoto(null)).toEqual({});
    expect(normalizarPayloadRemoto([1, 2])).toEqual({});
  });

  it('no confunde valores numéricos ya normalizados', () => {
    expect(codigoResultado('Victoria')).toBe(1);
    expect(codigoTipoPartido('Torneo')).toBe(2);
    expect(normalizarPayloadRemoto({ resultado: 2, tipo_partido: 3 })).toMatchObject({
      resultado: 2,
      tipoPartido: 3,
    });
  });
});

describe('payloadParaEscritorio', () => {
  it('genera snake_case y enums de texto compatibles con MiFutbolC', () => {
    const payload = payloadParaEscritorio({
      fechaHora: '2026-10-20T12:00:00',
      golesEquipo: 3,
      canchaNombre: 'Cancha Test',
      camisetaNombre: 'Titular',
      resultado: 1,
      tipoPartido: 2,
    });

    expect(payload).toEqual({
      fecha_hora: '2026-10-20T12:00:00',
      goles_equipo: 3,
      cancha_nombre: 'Cancha Test',
      camiseta_nombre: 'Titular',
      resultado: 'victoria',
      tipo_partido: 'torneo',
    });
  });

  it('puede volver a normalizarse sin perder los datos', () => {
    const original = {
      fechaHora: '2026-10-20T12:00:00',
      canchaNombre: 'Cancha Test',
      camisetaNombre: 'Titular',
      resultado: 3,
      tipoPartido: 3,
    };
    expect(normalizarPayloadRemoto(payloadParaEscritorio(original))).toEqual(original);
  });
});

describe('payloadEntidadParaEscritorio', () => {
  it('convierte los campos de camiseta y botín a snake_case', () => {
    expect(
      payloadEntidadParaEscritorio({
        nombre: 'Titular',
        colorPrincipal: 'Verde',
        costoCentavos: 25000,
        fueRegalo: true,
        activa: true,
      }),
    ).toEqual({
      nombre: 'Titular',
      color_principal: 'Verde',
      costo_centavos: 25000,
      fue_regalo: true,
      activa: true,
    });

    expect(
      payloadEntidadParaEscritorio({
        nombre: 'Predator',
        estadoFisico: 'Bueno',
        costoCentavos: 120000,
        activa: false,
      }),
    ).toEqual({
      nombre: 'Predator',
      estado_fisico: 'Bueno',
      costo_centavos: 120000,
      activa: false,
    });
  });
});
