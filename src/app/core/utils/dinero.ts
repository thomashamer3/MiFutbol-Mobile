export function aCentavos(valor: number | string | null | undefined): number {
  const numero = typeof valor === 'string' ? Number.parseFloat(valor.replace(',', '.')) : valor;
  if (numero === null || numero === undefined || Number.isNaN(numero)) {
    return 0;
  }
  return Math.round(numero * 100);
}

export function aPesos(centavos: number): number {
  return centavos / 100;
}

export function formatearPesos(centavos: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 2,
  }).format(aPesos(centavos));
}
