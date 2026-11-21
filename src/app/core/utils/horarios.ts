export function minutosAHora(minutos: number): string {
  if (minutos < 0) {
    return '';
  }
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return `${horas.toString().padStart(2, '0')}:${resto.toString().padStart(2, '0')}`;
}

export function horaAMinutos(hora: string): number {
  if (!hora || !hora.includes(':')) {
    return -1;
  }
  const [horas, minutos] = hora.split(':').map((parte) => Number.parseInt(parte, 10));
  if (Number.isNaN(horas) || Number.isNaN(minutos)) {
    return -1;
  }
  return horas * 60 + minutos;
}
