export function aInputFechaHora(iso: string | null | undefined): string {
  const fecha = iso ? new Date(iso) : new Date();
  if (Number.isNaN(fecha.getTime())) {
    return '';
  }
  const desfase = fecha.getTimezoneOffset() * 60_000;
  return new Date(fecha.getTime() - desfase).toISOString().slice(0, 16);
}

/**
 * `fecha_hora` del partido (contrato v2): hora de pared local "YYYY-MM-DDTHH:MM",
 * nunca UTC. Lo que trae zona (Z u offset) se pasa a la hora local; lo que no
 * la trae se recorta (sin segundos). Lo ilegible cae en "ahora".
 */
export function fechaHoraLocal(valor: string | null | undefined): string {
  const limpio = (valor ?? '').trim().replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpio)) {
    return `${limpio}T00:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(limpio)) {
    return limpio.slice(0, 16);
  }
  return aInputFechaHora(limpio) || aInputFechaHora(null);
}

export function desdeInputFechaHora(valor: string): string {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? new Date().toISOString() : fecha.toISOString();
}

export const DIAS_PARTIDO = [
  'Sin definir',
  'Madrugada',
  'Mañana',
  'Mediodía',
  'Tarde',
  'Atardecer',
  'Noche',
] as const;

export function limitesTardeAtardecer(mes: number): { tardeFin: number; atardecerFin: number } {
  if (mes >= 4 && mes <= 8) {
    return { tardeFin: 17, atardecerFin: 19 };
  }
  if (mes === 3 || mes === 9 || mes === 10) {
    return { tardeFin: 18, atardecerFin: 20 };
  }
  return { tardeFin: 19, atardecerFin: 21 };
}

export function calcularDiaPartido(fechaHoraIso: string): number {
  const fecha = new Date(fechaHoraIso);
  if (Number.isNaN(fecha.getTime())) {
    return 0;
  }

  const hora = fecha.getHours();
  const { tardeFin, atardecerFin } = limitesTardeAtardecer(fecha.getMonth() + 1);
  if (hora < 6) {
    return 1;
  }
  if (hora < 12) {
    return 2;
  }
  if (hora < 15) {
    return 3;
  }
  if (hora < tardeFin) {
    return 4;
  }
  if (hora < atardecerFin) {
    return 5;
  }
  return 6;
}

export function textoDiaPartido(codigo: number): string {
  return DIAS_PARTIDO[codigo] ?? DIAS_PARTIDO[0];
}

export function haceDiasIso(dias: number): string {
  return new Date(Date.now() - dias * 86_400_000).toISOString();
}

export function esFechaValida(valor: string): boolean {
  return !Number.isNaN(new Date(valor).getTime());
}

export function siguienteFechaRecurrencia(
  fechaHora: string,
  recurrente: string,
  desde: Date = new Date(),
): string | null {
  if (recurrente !== 'semanal' && recurrente !== 'mensual') {
    return null;
  }
  const base = new Date(fechaHora);
  if (Number.isNaN(base.getTime())) {
    return null;
  }

  const siguiente = new Date(base.getTime());
  let intentos = 0;
  do {
    if (recurrente === 'semanal') {
      siguiente.setDate(siguiente.getDate() + 7);
    } else {
      const dia = siguiente.getDate();
      siguiente.setDate(1);
      siguiente.setMonth(siguiente.getMonth() + 1);
      const ultimoDia = new Date(
        siguiente.getFullYear(),
        siguiente.getMonth() + 1,
        0,
      ).getDate();
      siguiente.setDate(Math.min(dia, ultimoDia));
    }
    intentos += 1;
  } while (siguiente.getTime() <= desde.getTime() && intentos < 120);

  return siguiente.toISOString();
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-01" → "ene"; con más de un año en el gráfico, "ene 26". */
export function etiquetasMes(meses: string[]): string[] {
  const variosAnios = new Set(meses.map((mes) => mes.slice(0, 4))).size > 1;
  return meses.map((mes) => {
    const nombre = MESES_CORTOS[Number(mes.slice(5, 7)) - 1];
    if (!nombre) {
      return mes;
    }
    return variosAnios ? `${nombre} ${mes.slice(2, 4)}` : nombre;
  });
}
