import { ResultadoPartido } from '../../shared/models/entidades';

export function resultadoDesdeMarcador(
  golesEquipo: number,
  golesRival: number,
): ResultadoPartido {
  if (golesEquipo > golesRival) {
    return 1;
  }
  if (golesEquipo < golesRival) {
    return 3;
  }
  return 2;
}

export function diferenciaFirmada(
  resultado: ResultadoPartido,
  magnitud: number,
): number {
  const valor = Math.max(0, Math.abs(Math.trunc(Number(magnitud) || 0)));
  if (resultado === 1) {
    return valor;
  }
  if (resultado === 3) {
    return -valor;
  }
  return 0;
}

export function valorEnteroEscala(valor: unknown, porDefecto = 5): number {
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) {
    return porDefecto;
  }
  return Math.min(10, Math.max(1, Math.round(numero)));
}
