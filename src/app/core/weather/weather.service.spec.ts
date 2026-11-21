import { describe, expect, it } from 'vitest';

import {
  categoriaClima,
  descripcionClima,
  interpretarClima,
  RespuestaOpenMeteo,
} from './weather.service';

describe('clima Open-Meteo', () => {
  const respuesta: RespuestaOpenMeteo = {
    hourly: {
      time: ['2026-10-20T20:00', '2026-10-20T21:00', '2026-10-20T22:00'],
      temperature_2m: [18, 16.5, 15],
      precipitation: [0, 1.2, 0.4],
      weather_code: [3, 61, 2],
      wind_speed_10m: [12, 20, 8],
      apparent_temperature: [19, 17, 14],
    },
  };

  it('extrae la hora local del partido', () => {
    const fecha = new Date(2026, 9, 20, 21, 0).toISOString();
    const clima = interpretarClima(respuesta, fecha);

    expect(clima).not.toBeNull();
    expect(clima?.temperaturaC).toBe(16.5);
    expect(clima?.precipMm).toBe(1.2);
    expect(clima?.windKmh).toBe(20);
    expect(clima?.weatherCode).toBe(61);
    expect(clima?.apparentTempC).toBe(17);
    expect(clima?.categoria).toBe(3);
    expect(clima?.climaJson).toContain('2026-10-20T21:00');
  });

  it('devuelve null si no hay una hora coincidente', () => {
    const fecha = new Date(2026, 9, 21, 3, 0).toISOString();
    expect(interpretarClima(respuesta, fecha)).toBeNull();
  });

  it('clasifica lluvia, sol, viento, frio y calor', () => {
    expect(categoriaClima(61, 16, 10)).toBe(3);
    expect(categoriaClima(0, 20, 5)).toBe(1);
    expect(categoriaClima(3, 20, 5)).toBe(2);
    expect(categoriaClima(3, 20, 40)).toBe(4);
    expect(categoriaClima(3, 3, 5)).toBe(5);
    expect(categoriaClima(3, 33, 5)).toBe(6);
  });

  it('describe la condicion del cielo segun el codigo WMO', () => {
    expect(descripcionClima(0)).toBe('Despejado');
    expect(descripcionClima(2)).toBe('Mayormente despejado');
    expect(descripcionClima(3)).toBe('Nublado');
    expect(descripcionClima(61)).toBe('Lluvia ligera');
    expect(descripcionClima(95)).toBe('Tormenta');
    expect(descripcionClima(null)).toBe('');
  });
});
