import { describe, expect, it } from 'vitest';

import botin from './fixtures-v2/botin.json';
import camiseta from './fixtures-v2/camiseta.json';
import cancha from './fixtures-v2/cancha.json';
import partido from './fixtures-v2/partido.json';
import partidoClavesExtra from './fixtures-v2/partido_claves_extra.json';
import partidoMin from './fixtures-v2/partido_min.json';
import {
  EntidadSync,
  Payload,
  comoPayload,
  parsearPayload,
  payloadValido,
  serializarPayload,
} from './sync-payload';

const FIXTURES: [EntidadSync, { payload: Payload }][] = [
  ['cancha', cancha],
  ['camiseta', camiseta],
  ['botin', botin],
  ['partido', partido],
  ['partido', partidoMin],
  ['partido', partidoClavesExtra],
];

describe('payload v2 (funciones puras)', () => {
  it('serializar(parsear(F), preservado = F.payload) == F.payload para cada fixture', () => {
    for (const [entidad, fixture] of FIXTURES) {
      const fila = parsearPayload(entidad, fixture.payload);
      expect(serializarPayload(entidad, fila, fixture.payload)).toEqual(fixture.payload);
    }
  });

  it('mapea enums de texto canónico a los códigos de Ionic, degradando el clima', () => {
    const fila = parsearPayload('partido', partido.payload);
    expect(fila).toMatchObject({
      fecha_hora: '2026-11-22T21:30',
      resultado: 1,
      tipo_partido: 2,
      formato_partido: 'Futbol 7',
      estado_cancha: 2,
      clima: 3, // lluvia_moderada → lluvia
      dia: 6,
      tarjeta: 2,
      precio_centavos: 650000,
      atajaste_todo_el_partido: 0,
      favorito: 1,
      cancha_uuid: cancha.uuid,
    });
    expect(parsearPayload('cancha', cancha.payload)).toMatchObject({
      tipo_cancha: 'Fútbol 5', // primer valor del array
      superficie: 'Césped sintético',
      techada_estado: 'Sí',
      activa: 0,
    });
    expect(parsearPayload('partido', partidoClavesExtra.payload)['clima']).toBe(0); // granizo
  });

  it('sin preservado escribe todas las claves conocidas con su texto canónico', () => {
    for (const [entidad, fixture] of FIXTURES.slice(1, 3)) {
      const fila = parsearPayload(entidad, fixture.payload);
      expect(serializarPayload(entidad, fila, null)).toEqual(fixture.payload);
    }
    const sinPreservar = serializarPayload('partido', parsearPayload('partido', partido.payload), null);
    expect(sinPreservar).toEqual({ ...partido.payload, clima: 'lluvia' });
    const canchaLocal = serializarPayload('cancha', parsearPayload('cancha', cancha.payload), null);
    expect(canchaLocal['tipo_cancha']).toEqual(['futbol_5']);
    expect(canchaLocal).not.toHaveProperty('tiene_marcador');
  });

  it('no degrada: sólo reescribe lo que cambió localmente', () => {
    const fila = parsearPayload('partido', partido.payload);
    const igual = serializarPayload('partido', { ...fila, clima: 3 }, partido.payload);
    expect(igual['clima']).toBe('lluvia_moderada');
    const cambiado = serializarPayload('partido', { ...fila, clima: 1, goles: 4 }, partido.payload);
    expect(cambiado).toMatchObject({ clima: 'despejado', goles: 4 });
    const extra = serializarPayload(
      'partido',
      parsearPayload('partido', partidoClavesExtra.payload),
      partidoClavesExtra.payload,
    );
    expect(extra['x_futuro']).toEqual({ a: 1 });
    // Una lápida resucitada parte de {}: las obligatorias siempre se escriben.
    expect(serializarPayload('partido', parsearPayload('partido', partidoMin.payload), {})).toEqual(
      partidoMin.payload,
    );
  });

  it('valida las claves obligatorias y acepta payload como texto', () => {
    expect(payloadValido('partido', partidoMin.payload)).toBe(true);
    expect(payloadValido('partido', { fecha_hora: '2026-11-23T10:15', goles: 1 })).toBe(false);
    expect(payloadValido('camiseta', { nombre: 3 })).toBe(false);
    expect(comoPayload('{"goles":2}')).toEqual({ goles: 2 });
    expect(comoPayload('no es json')).toEqual({});
    expect(comoPayload([1, 2])).toEqual({});
  });
});
