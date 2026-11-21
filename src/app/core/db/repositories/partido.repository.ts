import { Injectable, inject } from '@angular/core';

import {
  CambiosPartido,
  NuevoPartido,
  OrigenPartido,
  Partido,
  PartidoConRelaciones,
  ResumenInicio,
  TipoPartido,
} from '../../../shared/models/entidades';
import { haceDiasIso } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { FinanciamientoRepository } from './financiamiento.repository';
import { Fila, mapPartido, mapPartidoConRelaciones, numero, texto } from '../mappers';

const COLUMNAS = `
  id, uuid, cancha_id, camiseta_id, botin_id, equipo_id, fecha_hora, goles,
  asistencias, resultado, goles_equipo, goles_rival, diferencia_gol,
  rendimiento_general, cansancio, estado_animo, comentario_personal, clima, dia,
  precio_centavos, tipo_partido, rival_nombre, tipo_rival, posicion_jugada,
  minutos_jugados, intensidad, esfuerzo_percibido, condicion_cancha, estado_cancha,
  arbitraje, arbitraje_score, eventos_clave, rating_tecnico, rating_fisico,
  rating_mental, formato_partido, tarjeta, goles_en_contra, dolor_fisico,
  temperatura_c, lo_mejor, que_mejorar, tags, goles_detalle, asistencias_detalle,
  atajaste_todo_el_partido, precip_mm, wind_kmh, weather_code, apparent_temp_c,
  clima_json, estado, favorito, origen, eliminado, eliminado_en, creado_en, actualizado_en
`;

const COLUMNAS_CON_RELACIONES = `
  p.id, p.uuid, p.cancha_id, p.camiseta_id, p.botin_id, p.equipo_id, p.fecha_hora,
  p.goles, p.asistencias, p.resultado, p.goles_equipo, p.goles_rival,
  p.diferencia_gol, p.rendimiento_general, p.cansancio, p.estado_animo,
  p.comentario_personal, p.clima, p.dia, p.precio_centavos, p.tipo_partido,
  p.rival_nombre, p.tipo_rival, p.posicion_jugada, p.minutos_jugados, p.intensidad,
  p.esfuerzo_percibido, p.condicion_cancha, p.estado_cancha, p.arbitraje,
  p.arbitraje_score, p.eventos_clave, p.rating_tecnico, p.rating_fisico,
  p.rating_mental, p.formato_partido, p.tarjeta, p.goles_en_contra, p.dolor_fisico,
  p.temperatura_c, p.lo_mejor, p.que_mejorar, p.tags, p.goles_detalle,
  p.asistencias_detalle, p.atajaste_todo_el_partido, p.precip_mm, p.wind_kmh,
  p.weather_code, p.apparent_temp_c, p.clima_json, p.estado, p.favorito, p.origen,
  p.eliminado, p.eliminado_en, p.creado_en, p.actualizado_en,
  c.nombre AS cancha_nombre, k.nombre AS camiseta_nombre, e.nombre AS equipo_nombre,
  b.nombre AS botin_nombre
`;

// Sólo lo que muestran las tarjetas de listas (partidos, inicio, carrera); el
// mapper completa el resto con sus valores por defecto. El detalle usa
// obtenerConRelaciones con todas las columnas.
const COLUMNAS_LISTADO = `
  p.id, p.uuid, p.cancha_id, p.camiseta_id, p.botin_id, p.equipo_id, p.fecha_hora,
  p.goles, p.asistencias, p.resultado, p.tipo_partido, p.rival_nombre, p.estado,
  p.favorito, p.origen, p.eliminado, p.creado_en, p.actualizado_en,
  c.nombre AS cancha_nombre, k.nombre AS camiseta_nombre
`;

interface CampoPartido {
  columna: string;
  valor: (partido: Partido) => unknown;
}

const CAMPOS: readonly CampoPartido[] = [
  { columna: 'cancha_id', valor: (p) => p.canchaId },
  { columna: 'camiseta_id', valor: (p) => p.camisetaId },
  { columna: 'botin_id', valor: (p) => p.botinId },
  { columna: 'equipo_id', valor: (p) => p.equipoId },
  { columna: 'fecha_hora', valor: (p) => p.fechaHora },
  { columna: 'goles', valor: (p) => p.goles },
  { columna: 'asistencias', valor: (p) => p.asistencias },
  { columna: 'resultado', valor: (p) => p.resultado },
  { columna: 'goles_equipo', valor: (p) => p.golesEquipo },
  { columna: 'goles_rival', valor: (p) => p.golesRival },
  { columna: 'diferencia_gol', valor: (p) => p.diferenciaGol },
  { columna: 'rendimiento_general', valor: (p) => p.rendimientoGeneral },
  { columna: 'cansancio', valor: (p) => p.cansancio },
  { columna: 'estado_animo', valor: (p) => p.estadoAnimo },
  { columna: 'comentario_personal', valor: (p) => p.comentarioPersonal },
  { columna: 'clima', valor: (p) => p.clima },
  { columna: 'dia', valor: (p) => p.dia },
  { columna: 'precio_centavos', valor: (p) => p.precioCentavos },
  { columna: 'tipo_partido', valor: (p) => p.tipoPartido },
  { columna: 'rival_nombre', valor: (p) => p.rivalNombre },
  { columna: 'tipo_rival', valor: (p) => p.tipoRival },
  { columna: 'posicion_jugada', valor: (p) => p.posicionJugada },
  { columna: 'minutos_jugados', valor: (p) => p.minutosJugados },
  { columna: 'intensidad', valor: (p) => p.intensidad },
  { columna: 'esfuerzo_percibido', valor: (p) => p.esfuerzoPercibido },
  { columna: 'condicion_cancha', valor: (p) => p.condicionCancha },
  { columna: 'estado_cancha', valor: (p) => p.estadoCancha },
  { columna: 'arbitraje', valor: (p) => p.arbitraje },
  { columna: 'arbitraje_score', valor: (p) => p.arbitrajeScore },
  { columna: 'eventos_clave', valor: (p) => p.eventosClave },
  { columna: 'rating_tecnico', valor: (p) => p.ratingTecnico },
  { columna: 'rating_fisico', valor: (p) => p.ratingFisico },
  { columna: 'rating_mental', valor: (p) => p.ratingMental },
  { columna: 'formato_partido', valor: (p) => p.formatoPartido },
  { columna: 'tarjeta', valor: (p) => p.tarjeta },
  { columna: 'goles_en_contra', valor: (p) => p.golesEnContra },
  { columna: 'dolor_fisico', valor: (p) => p.dolorFisico },
  { columna: 'temperatura_c', valor: (p) => p.temperaturaC },
  { columna: 'lo_mejor', valor: (p) => p.loMejor },
  { columna: 'que_mejorar', valor: (p) => p.queMejorar },
  { columna: 'tags', valor: (p) => p.tags },
  { columna: 'goles_detalle', valor: (p) => p.golesDetalle },
  { columna: 'asistencias_detalle', valor: (p) => p.asistenciasDetalle },
  { columna: 'atajaste_todo_el_partido', valor: (p) => (p.atajasteTodoElPartido ? 1 : 0) },
  { columna: 'precip_mm', valor: (p) => p.precipMm },
  { columna: 'wind_kmh', valor: (p) => p.windKmh },
  { columna: 'weather_code', valor: (p) => p.weatherCode },
  { columna: 'apparent_temp_c', valor: (p) => p.apparentTempC },
  { columna: 'clima_json', valor: (p) => p.climaJson },
  { columna: 'estado', valor: (p) => p.estado },
  { columna: 'favorito', valor: (p) => (p.favorito ? 1 : 0) },
  { columna: 'origen', valor: (p) => p.origen },
];

const SQL_INSERT = `INSERT INTO partido (
  uuid, ${CAMPOS.map((campo) => campo.columna).join(', ')}, eliminado, creado_en, actualizado_en
) VALUES (?, ${CAMPOS.map(() => '?').join(', ')}, 0, ?, ?);`;

const SQL_UPDATE = `UPDATE partido SET
  ${CAMPOS.map((campo) => `${campo.columna} = ?`).join(', ')}, actualizado_en = ?
WHERE id = ? AND eliminado = 0;`;

export interface PartidoParaSync extends Partido {
  canchaUuid: string;
  canchaNombre: string;
  camisetaUuid: string;
  camisetaNombre: string;
}

export interface FiltrosPartidos {
  busqueda?: string;
  canchaId?: number;
  camisetaId?: number;
  tipoPartido?: TipoPartido;
  soloFavoritos?: boolean;
  incluirBorradores?: boolean;
  soloBorradores?: boolean;
  cursorFecha?: string;
  cursorId?: number;
  limite?: number;
}

@Injectable({ providedIn: 'root' })
export class PartidoRepository {
  private readonly db = inject(DatabaseService);
  private readonly finanzas = inject(FinanciamientoRepository);

  async listar(filtros: FiltrosPartidos = {}): Promise<PartidoConRelaciones[]> {
    const condicionesBase = ['p.eliminado = 0'];
    const valoresBase: unknown[] = [];

    if (!filtros.incluirBorradores) {
      condicionesBase.push("p.estado = 'finalizado'");
    }
    if (filtros.canchaId) {
      condicionesBase.push('p.cancha_id = ?');
      valoresBase.push(filtros.canchaId);
    }
    if (filtros.camisetaId) {
      condicionesBase.push('p.camiseta_id = ?');
      valoresBase.push(filtros.camisetaId);
    }
    if (filtros.tipoPartido) {
      condicionesBase.push('p.tipo_partido = ?');
      valoresBase.push(filtros.tipoPartido);
    }
    if (filtros.soloBorradores) {
      condicionesBase.push("p.estado = 'borrador'");
    }
    if (filtros.soloFavoritos) {
      condicionesBase.push('p.favorito = 1');
    }

    if (filtros.cursorFecha) {
      if (filtros.cursorId !== undefined) {
        condicionesBase.push('(p.fecha_hora, p.id) < (?, ?)');
        valoresBase.push(filtros.cursorFecha, filtros.cursorId);
      } else {
        condicionesBase.push('p.fecha_hora < ?');
        valoresBase.push(filtros.cursorFecha);
      }
    }

    const busqueda = filtros.busqueda?.trim() ?? '';
    const limite = filtros.limite ?? 50;
    const ftsDisponible = busqueda.length > 0 && this.db.busquedaFtsDisponible?.() === true;

    const ejecutar = async (conFts: boolean): Promise<PartidoConRelaciones[]> => {
      const condiciones = [...condicionesBase];
      const valores = [...valoresBase];

      if (busqueda) {
        if (conFts) {
          // FTS5 (sólo nativo): índice invertido en lugar de LIKE '%texto%'.
          condiciones.push(
            '(p.id IN (SELECT rowid FROM partido_fts WHERE partido_fts MATCH ?) OR c.nombre LIKE ? OR k.nombre LIKE ?)',
          );
          const patron = `%${busqueda}%`;
          valores.push(this.patronFts(busqueda), patron, patron);
        } else {
          condiciones.push(`(
            p.rival_nombre LIKE ? OR p.comentario_personal LIKE ? OR p.tags LIKE ?
            OR c.nombre LIKE ? OR k.nombre LIKE ?
          )`);
          const patron = `%${busqueda}%`;
          valores.push(patron, patron, patron, patron, patron);
        }
      }

      valores.push(limite);

      const filas = await this.db.consultar<Fila>(
        `SELECT ${COLUMNAS_LISTADO}
         FROM partido p
         LEFT JOIN cancha c ON c.id = p.cancha_id
         LEFT JOIN camiseta k ON k.id = p.camiseta_id
         WHERE ${condiciones.join(' AND ')}
         ORDER BY p.fecha_hora DESC, p.id DESC
         LIMIT ?;`,
        valores,
      );
      return filas.map(mapPartidoConRelaciones);
    };

    try {
      if (ftsDisponible) {
        const conFts = await ejecutar(true);
        if (conFts.length > 0) {
          return conFts;
        }
        // FTS5 encuentra palabras completas (no subcadenas). Si no devolvió
        // nada, se conserva el comportamiento histórico de LIKE '%texto%'.
        return ejecutar(false);
      }
      return await ejecutar(false);
    } catch (error) {
      if (!ftsDisponible) {
        throw error;
      }
      // Si el índice FTS quedó inconsistente no rompemos el listado: se vuelve
      // al LIKE de siempre.
      console.error(
        '[PartidoRepository] La búsqueda FTS5 falló; se reintenta con LIKE.',
        error,
      );
      return ejecutar(false);
    }
  }

  /** Convierte el texto libre en una consulta FTS5 segura (términos citados). */
  private patronFts(busqueda: string): string {
    return busqueda
      .split(/\s+/)
      .map((termino) => termino.replace(/"/g, '""'))
      .filter((termino) => termino.length > 0)
      .map((termino) => `"${termino}"`)
      .join(' ');
  }

  async obtener(id: number): Promise<Partido | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM partido WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapPartido(filas[0]) : null;
  }

  async obtenerConRelaciones(id: number): Promise<PartidoConRelaciones | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS_CON_RELACIONES}
       FROM partido p
       LEFT JOIN cancha c ON c.id = p.cancha_id
       LEFT JOIN camiseta k ON k.id = p.camiseta_id
       LEFT JOIN equipo e ON e.id = p.equipo_id
       LEFT JOIN botin b ON b.id = p.botin_id
       WHERE p.id = ? AND p.eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapPartidoConRelaciones(filas[0]) : null;
  }

  async crear(
    datos: NuevoPartido,
    opciones: {
      uuid?: string;
      encolar?: boolean;
      origen?: OrigenPartido;
      sincronizarFinanzas?: boolean;
    } = {},
  ): Promise<Partido> {
    const ahora = ahoraIso();
    const uuid = opciones.uuid ?? nuevoUuid();
    const partido: Partido = {
      id: 0,
      uuid,
      canchaId: datos.canchaId,
      camisetaId: datos.camisetaId,
      botinId: datos.botinId ?? null,
      equipoId: datos.equipoId ?? null,
      fechaHora: datos.fechaHora,
      goles: datos.goles,
      asistencias: datos.asistencias,
      resultado: datos.resultado,
      golesEquipo: datos.golesEquipo ?? -1,
      golesRival: datos.golesRival ?? -1,
      diferenciaGol: datos.diferenciaGol ?? 0,
      rendimientoGeneral: datos.rendimientoGeneral ?? 0,
      cansancio: datos.cansancio ?? 0,
      estadoAnimo: datos.estadoAnimo ?? 0,
      comentarioPersonal: datos.comentarioPersonal ?? '',
      clima: datos.clima ?? 0,
      dia: datos.dia ?? 0,
      precioCentavos: datos.precioCentavos ?? 0,
      tipoPartido: datos.tipoPartido,
      rivalNombre: datos.rivalNombre ?? '',
      tipoRival: datos.tipoRival ?? '',
      posicionJugada: datos.posicionJugada ?? '',
      minutosJugados: datos.minutosJugados ?? 0,
      intensidad: datos.intensidad ?? 0,
      esfuerzoPercibido: datos.esfuerzoPercibido ?? 0,
      condicionCancha: datos.condicionCancha ?? '',
      estadoCancha: datos.estadoCancha ?? 0,
      arbitraje: datos.arbitraje ?? '',
      arbitrajeScore: datos.arbitrajeScore ?? 0,
      eventosClave: datos.eventosClave ?? '',
      ratingTecnico: datos.ratingTecnico ?? 0,
      ratingFisico: datos.ratingFisico ?? 0,
      ratingMental: datos.ratingMental ?? 0,
      formatoPartido: datos.formatoPartido ?? '',
      tarjeta: datos.tarjeta ?? 1,
      golesEnContra: datos.golesEnContra ?? 0,
      dolorFisico: datos.dolorFisico ?? 0,
      temperaturaC: datos.temperaturaC ?? null,
      loMejor: datos.loMejor ?? '',
      queMejorar: datos.queMejorar ?? '',
      tags: datos.tags ?? '',
      golesDetalle: datos.golesDetalle ?? '',
      asistenciasDetalle: datos.asistenciasDetalle ?? '',
      atajasteTodoElPartido: datos.atajasteTodoElPartido ?? true,
      precipMm: datos.precipMm ?? null,
      windKmh: datos.windKmh ?? null,
      weatherCode: datos.weatherCode ?? null,
      apparentTempC: datos.apparentTempC ?? null,
      climaJson: datos.climaJson ?? '',
      estado: datos.estado ?? 'finalizado',
      favorito: datos.favorito ?? false,
      origen: opciones.origen ?? datos.origen ?? 'local',
      eliminado: false,
      eliminadoEn: null,
      creadoEn: ahora,
      actualizadoEn: ahora,
    };

    return this.db.transaccion(async () => {
      const resultado = await this.db.ejecutar(SQL_INSERT, [
        uuid,
        ...CAMPOS.map((campo) => campo.valor(partido)),
        ahora,
        ahora,
      ]);
      const id = resultado.ultimoId;
      if (!id) {
        throw new Error('No se pudo crear el partido.');
      }
      if (opciones.encolar !== false) {
        await this.encolarSync(id, uuid, 'upsert', ahora);
      }
      if (opciones.sincronizarFinanzas !== false) {
        await this.finanzas.sincronizarGastoPartido(
          id,
          partido.fechaHora,
          partido.precioCentavos,
          `Partido #${id}`,
        );
      }
      const creado = await this.obtener(id);
      if (!creado) {
        throw new Error('No se pudo leer el partido creado.');
      }
      return creado;
    });
  }

  async actualizar(
    id: number,
    cambios: CambiosPartido,
    opciones: { encolar?: boolean } = {},
  ): Promise<Partido> {
    const actual = await this.obtener(id);
    if (!actual) {
      throw new Error('El partido no existe o está eliminado.');
    }

    const ahora = ahoraIso();
    const partido: Partido = { ...actual, ...cambios, actualizadoEn: ahora };
    return this.db.transaccion(async () => {
      const resultado = await this.db.ejecutar(SQL_UPDATE, [
        ...CAMPOS.map((campo) => campo.valor(partido)),
        ahora,
        id,
      ]);
      if (resultado.cambios === 0) {
        throw new Error('No se pudo leer el partido actualizado.');
      }
      if (opciones.encolar !== false) {
        await this.encolarSync(id, partido.uuid, 'upsert', ahora);
      }
      if (
        partido.precioCentavos !== actual.precioCentavos ||
        partido.fechaHora !== actual.fechaHora
      ) {
        await this.finanzas.sincronizarGastoPartido(
          id,
          partido.fechaHora,
          partido.precioCentavos,
          `Partido #${id}`,
        );
      }
      // Lo escrito es exactamente `partido`: no hace falta releerlo.
      return partido;
    });
  }

  async duplicar(id: number, fechaHora: string): Promise<Partido> {
    const original = await this.obtener(id);
    if (!original) {
      throw new Error('El partido a duplicar no existe.');
    }

    return this.crear({
      canchaId: original.canchaId,
      camisetaId: original.camisetaId,
      botinId: original.botinId,
      equipoId: original.equipoId,
      fechaHora,
      goles: original.goles,
      asistencias: original.asistencias,
      resultado: original.resultado,
      golesEquipo: original.golesEquipo,
      golesRival: original.golesRival,
      diferenciaGol: original.diferenciaGol,
      rendimientoGeneral: original.rendimientoGeneral,
      cansancio: original.cansancio,
      estadoAnimo: original.estadoAnimo,
      comentarioPersonal: original.comentarioPersonal,
      clima: original.clima,
      dia: original.dia,
      precioCentavos: original.precioCentavos,
      tipoPartido: original.tipoPartido,
      rivalNombre: original.rivalNombre,
      tipoRival: original.tipoRival,
      posicionJugada: original.posicionJugada,
      minutosJugados: original.minutosJugados,
      intensidad: original.intensidad,
      esfuerzoPercibido: original.esfuerzoPercibido,
      condicionCancha: original.condicionCancha,
      estadoCancha: original.estadoCancha,
      arbitraje: original.arbitraje,
      arbitrajeScore: original.arbitrajeScore,
      eventosClave: original.eventosClave,
      ratingTecnico: original.ratingTecnico,
      ratingFisico: original.ratingFisico,
      ratingMental: original.ratingMental,
      formatoPartido: original.formatoPartido,
      tarjeta: original.tarjeta,
      golesEnContra: original.golesEnContra,
      dolorFisico: original.dolorFisico,
      temperaturaC: original.temperaturaC,
      loMejor: original.loMejor,
      queMejorar: original.queMejorar,
      tags: original.tags,
      golesDetalle: original.golesDetalle,
      asistenciasDetalle: original.asistenciasDetalle,
      atajasteTodoElPartido: original.atajasteTodoElPartido,
      precipMm: original.precipMm,
      windKmh: original.windKmh,
      weatherCode: original.weatherCode,
      apparentTempC: original.apparentTempC,
      climaJson: original.climaJson,
      estado: 'borrador',
      favorito: false,
      origen: 'local',
    });
  }

  async cambiarFavorito(id: number, favorito: boolean): Promise<void> {
    await this.db.ejecutar(
      'UPDATE partido SET favorito = ?, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
      [favorito ? 1 : 0, ahoraIso(), id],
    );
  }

  async eliminar(id: number): Promise<void> {
    const partido = await this.obtener(id);
    if (!partido) {
      return;
    }

    const ahora = ahoraIso();
    await this.db.transaccion(async () => {
      await this.db.ejecutar(
        'UPDATE partido SET eliminado = 1, eliminado_en = ?, actualizado_en = ? WHERE id = ?;',
        [ahora, ahora, id],
      );
      await this.encolarSync(id, partido.uuid, 'delete', ahora);
    });
  }

  async restaurar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.transaccion(async () => {
      await this.db.ejecutar(
        'UPDATE partido SET eliminado = 0, eliminado_en = NULL, actualizado_en = ? WHERE id = ?;',
        [ahora, id],
      );
      await this.db.ejecutar(
        "DELETE FROM sync_dirty WHERE uuid = (SELECT uuid FROM partido WHERE id = ?) AND operacion = 'delete' AND estado = 'pendiente';",
        [id],
      );
      await this.db.ejecutar(
        `INSERT INTO sync_dirty (partido_id, uuid, operacion, estado, creado_en, actualizado_en)
         SELECT id, uuid, 'upsert', 'pendiente', ?, ? FROM partido WHERE id = ?
         ON CONFLICT(uuid, operacion, estado) DO UPDATE SET
           partido_id = excluded.partido_id,
           actualizado_en = excluded.actualizado_en,
           ultimo_error = '';`,
        [ahora, ahora, id],
      );
    });
  }

  async listarPapelera(): Promise<PartidoConRelaciones[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS_CON_RELACIONES}
       FROM partido p
       LEFT JOIN cancha c ON c.id = p.cancha_id
       LEFT JOIN camiseta k ON k.id = p.camiseta_id
       LEFT JOIN equipo e ON e.id = p.equipo_id
       LEFT JOIN botin b ON b.id = p.botin_id
       WHERE p.eliminado = 1
       ORDER BY p.eliminado_en DESC;`,
    );
    return filas.map(mapPartidoConRelaciones);
  }

  async purgarEliminados(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      `DELETE FROM partido
       WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;`,
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async resumen(): Promise<ResumenInicio> {
    const filas = await this.db.consultar<Fila>(
      `SELECT
        COUNT(*) AS partidos,
        COALESCE(SUM(goles), 0) AS goles,
        COALESCE(SUM(asistencias), 0) AS asistencias,
        COALESCE(SUM(CASE WHEN resultado = 1 THEN 1 ELSE 0 END), 0) AS victorias
       FROM partido
       WHERE eliminado = 0 AND estado = 'finalizado';`,
    );
    const fila = filas[0];
    const partidos = fila ? numero(fila, 'partidos') : 0;
    const goles = fila ? numero(fila, 'goles') : 0;
    const asistencias = fila ? numero(fila, 'asistencias') : 0;
    const victorias = fila ? numero(fila, 'victorias') : 0;

    return {
      partidos,
      goles,
      asistencias,
      victorias,
      porcentajeVictorias: partidos > 0 ? Math.round((victorias / partidos) * 1000) / 10 : 0,
      promedioGolesAsistencias:
        partidos > 0 ? Math.round(((goles + asistencias) / partidos) * 100) / 100 : 0,
    };
  }

  async contarPendientesSync(): Promise<number> {
    const filas = await this.db.consultar<Fila>(
      "SELECT COUNT(*) AS total FROM sync_dirty WHERE estado = 'pendiente';",
    );
    return filas[0] ? numero(filas[0], 'total') : 0;
  }

  private async encolarSync(
    partidoId: number,
    uuid: string,
    operacion: 'upsert' | 'delete',
    ahora: string,
  ): Promise<void> {
    await this.db.ejecutar(
      `INSERT INTO sync_dirty (partido_id, uuid, operacion, estado, creado_en, actualizado_en)
       VALUES (?, ?, ?, 'pendiente', ?, ?)
       ON CONFLICT(uuid, operacion, estado) DO UPDATE SET
         partido_id = excluded.partido_id,
         actualizado_en = excluded.actualizado_en,
         ultimo_error = '';`,
      [partidoId, uuid, operacion, ahora, ahora],
    );
  }

  async obtenerPorUuid(uuid: string): Promise<Partido | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM partido WHERE uuid = ? AND eliminado = 0 LIMIT 1;`,
      [uuid],
    );
    return filas[0] ? mapPartido(filas[0]) : null;
  }

  async obtenerParaSync(id: number): Promise<PartidoParaSync | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS_CON_RELACIONES}, c.uuid AS cancha_uuid, k.uuid AS camiseta_uuid
       FROM partido p
       LEFT JOIN cancha c ON c.id = p.cancha_id
       LEFT JOIN camiseta k ON k.id = p.camiseta_id
       LEFT JOIN equipo e ON e.id = p.equipo_id
       LEFT JOIN botin b ON b.id = p.botin_id
       WHERE p.id = ? AND p.eliminado = 0 LIMIT 1;`,
      [id],
    );
    const fila = filas[0];
    if (!fila) {
      return null;
    }
    return {
      ...mapPartidoConRelaciones(fila),
      canchaUuid: texto(fila, 'cancha_uuid'),
      camisetaUuid: texto(fila, 'camiseta_uuid'),
    };
  }

  async reencolarTodos(): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `INSERT INTO sync_dirty (partido_id, uuid, operacion, estado, creado_en, actualizado_en)
       SELECT id, uuid, 'upsert', 'pendiente', ?, ? FROM partido WHERE eliminado = 0
       ON CONFLICT(uuid, operacion, estado) DO UPDATE SET
         partido_id = excluded.partido_id,
         actualizado_en = excluded.actualizado_en,
         ultimo_error = '';`,
      [ahora, ahora],
    );
  }

  async reencolarUuid(uuid: string): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `INSERT INTO sync_dirty (partido_id, uuid, operacion, estado, creado_en, actualizado_en)
       SELECT id, uuid, 'upsert', 'pendiente', ?, ? FROM partido WHERE eliminado = 0 AND uuid = ?
       ON CONFLICT(uuid, operacion, estado) DO UPDATE SET
         partido_id = excluded.partido_id,
         actualizado_en = excluded.actualizado_en,
         ultimo_error = '';`,
      [ahora, ahora, uuid],
    );
  }

  async listarPorDia(fecha: string): Promise<PartidoConRelaciones[]> {
    const inicio = new Date(`${fecha}T00:00:00`).toISOString();
    const fin = new Date(`${fecha}T23:59:59.999`).toISOString();
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS_CON_RELACIONES}
       FROM partido p
       LEFT JOIN cancha c ON c.id = p.cancha_id
       LEFT JOIN camiseta k ON k.id = p.camiseta_id
       LEFT JOIN equipo e ON e.id = p.equipo_id
       LEFT JOIN botin b ON b.id = p.botin_id
       WHERE p.eliminado = 0 AND p.fecha_hora >= ? AND p.fecha_hora <= ?
       ORDER BY p.fecha_hora ASC;`,
      [inicio, fin],
    );
    return filas.map(mapPartidoConRelaciones);
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM partido WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}
