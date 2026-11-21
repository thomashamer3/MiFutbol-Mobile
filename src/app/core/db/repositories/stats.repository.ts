import { Injectable, inject } from '@angular/core';

import { DatabaseService } from '../database.service';
import { Fila, numero, texto } from '../mappers';

export interface ResumenEstadisticas {
  partidos: number;
  goles: number;
  asistencias: number;
  victorias: number;
  empates: number;
  derrotas: number;
  porcentajeVictorias: number;
  promedioGolesAsistencias: number;
  rendimientoPromedio: number;
  mejorRacha: number;
}

export interface EstadisticaEntidad {
  id: number;
  nombre: string;
  partidos: number;
  goles: number;
  asistencias: number;
  victorias: number;
  promedio: number;
}

export interface PuntoMes {
  mes: string;
  partidos: number;
  goles: number;
  asistencias: number;
}

export interface RegistroPartido {
  id: number;
  rival: string;
  cancha: string;
  fechaHora: string;
  valor: number;
}

export interface RecordsEstadisticas {
  topGoles: RegistroPartido[];
  topAsistencias: RegistroPartido[];
  topRendimiento: RegistroPartido[];
  mejorRacha: number;
}

export function calcularMejorRacha(resultados: readonly number[]): number {
  let maxima = 0;
  let actual = 0;
  for (const resultado of resultados) {
    if (resultado === 1) {
      actual += 1;
      maxima = Math.max(maxima, actual);
    } else {
      actual = 0;
    }
  }
  return maxima;
}

@Injectable({ providedIn: 'root' })
export class StatsRepository {
  private readonly db = inject(DatabaseService);
  private rachaEnCurso: Promise<number> | null = null;

  async resumen(): Promise<ResumenEstadisticas> {
    const filas = await this.db.consultar<Fila>(
      `SELECT
        COUNT(*) AS partidos,
        COALESCE(SUM(goles), 0) AS goles,
        COALESCE(SUM(asistencias), 0) AS asistencias,
        COALESCE(SUM(CASE WHEN resultado = 1 THEN 1 ELSE 0 END), 0) AS victorias,
        COALESCE(SUM(CASE WHEN resultado = 2 THEN 1 ELSE 0 END), 0) AS empates,
        COALESCE(SUM(CASE WHEN resultado = 3 THEN 1 ELSE 0 END), 0) AS derrotas,
        COALESCE(AVG(CASE WHEN rendimiento_general > 0 THEN rendimiento_general END), 0) AS rendimiento
       FROM partido
       WHERE eliminado = 0 AND estado = 'finalizado';`,
    );
    const fila = filas[0];
    const partidos = fila ? numero(fila, 'partidos') : 0;
    const goles = fila ? numero(fila, 'goles') : 0;
    const asistencias = fila ? numero(fila, 'asistencias') : 0;
    const victorias = fila ? numero(fila, 'victorias') : 0;
    const empates = fila ? numero(fila, 'empates') : 0;
    const derrotas = fila ? numero(fila, 'derrotas') : 0;
    const rendimiento = fila ? numero(fila, 'rendimiento') : 0;
    const mejorRacha = await this.mejorRacha();

    return {
      partidos,
      goles,
      asistencias,
      victorias,
      empates,
      derrotas,
      porcentajeVictorias: partidos > 0 ? Math.round((victorias / partidos) * 1000) / 10 : 0,
      promedioGolesAsistencias:
        partidos > 0 ? Math.round(((goles + asistencias) / partidos) * 100) / 100 : 0,
      rendimientoPromedio: Math.round(rendimiento * 10) / 10,
      mejorRacha,
    };
  }

  async porCamiseta(): Promise<EstadisticaEntidad[]> {
    return this.estadisticasPorEntidad(
      'camiseta',
      'k',
      `LEFT JOIN partido p
         ON p.camiseta_id = k.id AND p.eliminado = 0 AND p.estado = 'finalizado'`,
    );
  }

  async porCancha(): Promise<EstadisticaEntidad[]> {
    return this.estadisticasPorEntidad(
      'cancha',
      'c',
      `LEFT JOIN partido p
         ON p.cancha_id = c.id AND p.eliminado = 0 AND p.estado = 'finalizado'`,
    );
  }

  async porMes(): Promise<PuntoMes[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT
        substr(fecha_hora, 1, 7) AS mes,
        COUNT(*) AS partidos,
        COALESCE(SUM(goles), 0) AS goles,
        COALESCE(SUM(asistencias), 0) AS asistencias
       FROM partido
       WHERE eliminado = 0 AND estado = 'finalizado'
       GROUP BY mes
       ORDER BY mes DESC
       LIMIT 24;`,
    );
    return filas
      .map((fila) => ({
        mes: texto(fila, 'mes'),
        partidos: numero(fila, 'partidos'),
        goles: numero(fila, 'goles'),
        asistencias: numero(fila, 'asistencias'),
      }))
      .reverse();
  }

  async records(): Promise<RecordsEstadisticas> {
    const consulta = async (columna: string): Promise<RegistroPartido[]> => {
      const filas = await this.db.consultar<Fila>(
        `SELECT p.id, p.rival_nombre, p.fecha_hora, c.nombre AS cancha_nombre,
                p.${columna} AS valor
         FROM partido p
         LEFT JOIN cancha c ON c.id = p.cancha_id
         WHERE p.eliminado = 0 AND p.estado = 'finalizado' AND p.${columna} > 0
         ORDER BY p.${columna} DESC, p.fecha_hora DESC
         LIMIT 5;`,
      );
      return filas.map((fila) => ({
        id: numero(fila, 'id'),
        rival: texto(fila, 'rival_nombre'),
        cancha: texto(fila, 'cancha_nombre'),
        fechaHora: texto(fila, 'fecha_hora'),
        valor: numero(fila, 'valor'),
      }));
    };

    const [topGoles, topAsistencias, topRendimiento, mejorRacha] = await Promise.all([
      consulta('goles'),
      consulta('asistencias'),
      consulta('rendimiento_general'),
      this.mejorRacha(),
    ]);
    return { topGoles, topAsistencias, topRendimiento, mejorRacha };
  }

  /**
   * La racha recorre todos los partidos: si resumen() y records() se piden a la
   * vez (pantalla de estadísticas) comparten la misma lectura en curso.
   */
  private mejorRacha(): Promise<number> {
    this.rachaEnCurso ??= this.db
      .consultar<Fila>(
        `SELECT resultado FROM partido
         WHERE eliminado = 0 AND estado = 'finalizado'
         ORDER BY fecha_hora ASC, id ASC;`,
      )
      .then((filas) => calcularMejorRacha(filas.map((fila) => numero(fila, 'resultado'))))
      .finally(() => {
        this.rachaEnCurso = null;
      });
    return this.rachaEnCurso;
  }

  private async estadisticasPorEntidad(
    tabla: 'camiseta' | 'cancha',
    alias: string,
    join: string,
  ): Promise<EstadisticaEntidad[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT
        ${alias}.id AS id,
        ${alias}.nombre AS nombre,
        COUNT(p.id) AS partidos,
        COALESCE(SUM(p.goles), 0) AS goles,
        COALESCE(SUM(p.asistencias), 0) AS asistencias,
        COALESCE(SUM(CASE WHEN p.resultado = 1 THEN 1 ELSE 0 END), 0) AS victorias
       FROM ${tabla} ${alias}
       ${join}
       WHERE ${alias}.eliminado = 0
       GROUP BY ${alias}.id
       ORDER BY partidos DESC, goles DESC, ${alias}.nombre ASC;`,
    );
    return filas.map((fila) => {
      const partidos = numero(fila, 'partidos');
      const goles = numero(fila, 'goles');
      const asistencias = numero(fila, 'asistencias');
      return {
        id: numero(fila, 'id'),
        nombre: texto(fila, 'nombre'),
        partidos,
        goles,
        asistencias,
        victorias: numero(fila, 'victorias'),
        promedio: partidos > 0 ? Math.round(((goles + asistencias) / partidos) * 100) / 100 : 0,
      };
    });
  }
}
