import { Injectable } from '@angular/core';

import { aInputFechaHora } from '../utils/fechas';

export interface ClimaPartido {
  temperaturaC: number | null;
  precipMm: number | null;
  windKmh: number | null;
  weatherCode: number | null;
  apparentTempC: number | null;
  climaJson: string;
  categoria: number;
}

export interface RespuestaOpenMeteo {
  hourly?: {
    time?: string[];
    temperature_2m?: (number | null)[];
    precipitation?: (number | null)[];
    weather_code?: (number | null)[];
    wind_speed_10m?: (number | null)[];
    apparent_temperature?: (number | null)[];
  };
}

const CATEGORIA_SOLEADO = 1;
const CATEGORIA_NUBLADO = 2;
const CATEGORIA_LLUVIA = 3;
const CATEGORIA_VIENTO = 4;
const CATEGORIA_FRIO = 5;
const CATEGORIA_CALOR = 6;

export function descripcionClima(codigo: number | null): string {
  if (codigo === null) {
    return '';
  }
  if (codigo === 0) return 'Despejado';
  if (codigo <= 2) return 'Mayormente despejado';
  if (codigo === 3) return 'Nublado';
  if (codigo === 45 || codigo === 48) return 'Niebla';
  if (codigo >= 51 && codigo <= 57) return 'Llovizna';
  if (codigo === 61) return 'Lluvia ligera';
  if (codigo === 63) return 'Lluvia moderada';
  if (codigo === 65) return 'Lluvia fuerte';
  if (codigo === 66 || codigo === 67) return 'Lluvia helada';
  if (codigo >= 71 && codigo <= 77) return 'Nieve';
  if (codigo >= 80 && codigo <= 82) return 'Chubascos';
  if (codigo === 85 || codigo === 86) return 'Chubascos de nieve';
  if (codigo >= 95) return 'Tormenta';
  return 'Variable';
}

export function categoriaClima(
  codigo: number | null,
  temperatura: number | null,
  viento: number | null,
): number {
  if (codigo !== null) {
    if (
      (codigo >= 51 && codigo <= 67) ||
      (codigo >= 71 && codigo <= 77) ||
      (codigo >= 80 && codigo <= 86) ||
      (codigo >= 95 && codigo <= 99)
    ) {
      return CATEGORIA_LLUVIA;
    }
  }

  if (viento !== null && viento >= 35) {
    return CATEGORIA_VIENTO;
  }
  if (temperatura !== null && temperatura <= 5) {
    return CATEGORIA_FRIO;
  }
  if (temperatura !== null && temperatura >= 30) {
    return CATEGORIA_CALOR;
  }
  if (codigo !== null && codigo <= 1) {
    return CATEGORIA_SOLEADO;
  }
  return CATEGORIA_NUBLADO;
}

export function interpretarClima(
  respuesta: RespuestaOpenMeteo,
  fechaHoraIso: string,
): ClimaPartido | null {
  const horaLocal = aInputFechaHora(fechaHoraIso).slice(0, 13);
  const tiempos = respuesta.hourly?.time ?? [];
  const indice = tiempos.findIndex((tiempo) => tiempo.slice(0, 13) === horaLocal);
  if (indice < 0) {
    return null;
  }

  const temperatura = respuesta.hourly?.temperature_2m?.[indice] ?? null;
  const lluvia = respuesta.hourly?.precipitation?.[indice] ?? null;
  const codigo = respuesta.hourly?.weather_code?.[indice] ?? null;
  const viento = respuesta.hourly?.wind_speed_10m?.[indice] ?? null;
  const sensacion = respuesta.hourly?.apparent_temperature?.[indice] ?? null;

  return {
    temperaturaC: temperatura,
    precipMm: lluvia,
    windKmh: viento,
    weatherCode: codigo,
    apparentTempC: sensacion,
    climaJson: JSON.stringify({
      hora: tiempos[indice],
      temperatura_c: temperatura,
      precip_mm: lluvia,
      weather_code: codigo,
      wind_kmh: viento,
      apparent_temp_c: sensacion,
    }),
    categoria: categoriaClima(codigo, temperatura, viento),
  };
}

@Injectable({ providedIn: 'root' })
export class WeatherService {
  async obtenerClima(
    latitud: number,
    longitud: number,
    fechaHoraIso: string,
  ): Promise<ClimaPartido | null> {
    const fecha = new Date(fechaHoraIso);
    if (Number.isNaN(fecha.getTime())) {
      return null;
    }

    const antiguedadDias = (Date.now() - fecha.getTime()) / 86_400_000;
    const fechaConsulta = aInputFechaHora(fechaHoraIso).slice(0, 10);
    const parametros = new URLSearchParams({
      latitude: String(latitud),
      longitude: String(longitud),
      hourly:
        'temperature_2m,precipitation,weather_code,wind_speed_10m,apparent_temperature',
      timezone: 'auto',
    });

    let base = 'https://api.open-meteo.com/v1/forecast';
    if (antiguedadDias > 5) {
      base = 'https://archive-api.open-meteo.com/v1/archive';
      parametros.set('start_date', fechaConsulta);
      parametros.set('end_date', fechaConsulta);
    } else {
      parametros.set('past_days', '7');
      parametros.set('forecast_days', '1');
    }

    const abortador = new AbortController();
    const temporizador = setTimeout(() => abortador.abort(), 6000);
    try {
      const respuesta = await fetch(`${base}?${parametros.toString()}`, {
        signal: abortador.signal,
      });
      if (!respuesta.ok) {
        return null;
      }
      const json = (await respuesta.json()) as RespuestaOpenMeteo;
      return interpretarClima(json, fechaHoraIso);
    } catch {
      return null;
    } finally {
      clearTimeout(temporizador);
    }
  }
}
