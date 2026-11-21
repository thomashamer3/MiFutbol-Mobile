import { Injectable, inject } from '@angular/core';

import {
  CambiosFinanciamiento,
  Financiamiento,
  NuevoFinanciamiento,
} from '../../../shared/models/entidades';
import { haceDiasIso } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapFinanciamiento, numero } from '../mappers';

const COLUMNAS = `
  id, uuid, fecha, tipo, categoria, descripcion, monto_centavos, item_especifico,
  partido_id, eliminado, eliminado_en, creado_en, actualizado_en
`;

export const CATEGORIA_PARTIDO = 1;
export const CATEGORIAS_FINANZAS = [
  { valor: 1, etiqueta: 'Partido' },
  { valor: 2, etiqueta: 'Equipamiento' },
  { valor: 3, etiqueta: 'Cancha' },
  { valor: 4, etiqueta: 'Transporte' },
  { valor: 5, etiqueta: 'Otra' },
] as const;

export interface ResumenFinanzas {
  ingresosCentavos: number;
  gastosCentavos: number;
  balanceCentavos: number;
}

export interface ResumenMesFinanzas extends ResumenFinanzas {
  mes: string;
  presupuestoCentavos: number;
  restanteCentavos: number;
  porcentajePresupuesto: number;
}

@Injectable({ providedIn: 'root' })
export class FinanciamientoRepository {
  private readonly db = inject(DatabaseService);

  async listar(mes?: string): Promise<Financiamiento[]> {
    const condiciones = ['eliminado = 0'];
    const valores: unknown[] = [];
    if (mes) {
      condiciones.push('fecha LIKE ?');
      valores.push(`${mes}%`);
    }
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM financiamiento
       WHERE ${condiciones.join(' AND ')}
       ORDER BY fecha DESC, id DESC;`,
      valores,
    );
    return filas.map(mapFinanciamiento);
  }

  async obtener(id: number): Promise<Financiamiento | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM financiamiento WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapFinanciamiento(filas[0]) : null;
  }

  async crear(datos: NuevoFinanciamiento): Promise<Financiamiento> {
    const ahora = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO financiamiento (
        uuid, fecha, tipo, categoria, descripcion, monto_centavos, item_especifico,
        partido_id, eliminado, creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [
        nuevoUuid(),
        datos.fecha,
        datos.tipo,
        datos.categoria,
        datos.descripcion,
        datos.montoCentavos,
        datos.itemEspecifico ?? null,
        datos.partidoId ?? null,
        ahora,
        ahora,
      ],
    );
    const creado = resultado.ultimoId ? await this.obtener(resultado.ultimoId) : null;
    if (!creado) {
      throw new Error('No se pudo crear el movimiento.');
    }
    return creado;
  }

  async actualizar(id: number, cambios: CambiosFinanciamiento): Promise<Financiamiento> {
    const actual = await this.obtener(id);
    if (!actual) {
      throw new Error('El movimiento no existe.');
    }
    const datos = { ...actual, ...cambios };
    await this.db.ejecutar(
      `UPDATE financiamiento SET fecha = ?, tipo = ?, categoria = ?, descripcion = ?,
       monto_centavos = ?, item_especifico = ?, partido_id = ?, actualizado_en = ?
       WHERE id = ? AND eliminado = 0;`,
      [
        datos.fecha,
        datos.tipo,
        datos.categoria,
        datos.descripcion,
        datos.montoCentavos,
        datos.itemEspecifico,
        datos.partidoId,
        ahoraIso(),
        id,
      ],
    );
    const actualizado = await this.obtener(id);
    if (!actualizado) {
      throw new Error('No se pudo actualizar el movimiento.');
    }
    return actualizado;
  }

  async eliminar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      'UPDATE financiamiento SET eliminado = 1, eliminado_en = ?, actualizado_en = ? WHERE id = ?;',
      [ahora, ahora, id],
    );
  }

  async restaurar(id: number): Promise<void> {
    await this.db.ejecutar(
      'UPDATE financiamiento SET eliminado = 0, eliminado_en = NULL, actualizado_en = ? WHERE id = ?;',
      [ahoraIso(), id],
    );
  }

  async listarPapelera(): Promise<Financiamiento[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM financiamiento WHERE eliminado = 1 ORDER BY eliminado_en DESC;`,
    );
    return filas.map(mapFinanciamiento);
  }

  async resumen(): Promise<ResumenFinanzas> {
    const filas = await this.db.consultar<Fila>(
      `SELECT
        COALESCE(SUM(CASE WHEN tipo = 2 THEN monto_centavos ELSE 0 END), 0) AS ingresos,
        COALESCE(SUM(CASE WHEN tipo = 1 THEN monto_centavos ELSE 0 END), 0) AS gastos
       FROM financiamiento WHERE eliminado = 0;`,
    );
    const ingresos = filas[0] ? numero(filas[0], 'ingresos') : 0;
    const gastos = filas[0] ? numero(filas[0], 'gastos') : 0;
    return {
      ingresosCentavos: ingresos,
      gastosCentavos: gastos,
      balanceCentavos: ingresos - gastos,
    };
  }

  async resumenMes(mes: string): Promise<ResumenMesFinanzas> {
    const filas = await this.db.consultar<Fila>(
      `SELECT
        COALESCE(SUM(CASE WHEN tipo = 2 THEN monto_centavos ELSE 0 END), 0) AS ingresos,
        COALESCE(SUM(CASE WHEN tipo = 1 THEN monto_centavos ELSE 0 END), 0) AS gastos
       FROM financiamiento WHERE eliminado = 0 AND fecha LIKE ?;`,
      [`${mes}%`],
    );
    const presupuesto = await this.obtenerPresupuesto(mes);
    const ingresos = filas[0] ? numero(filas[0], 'ingresos') : 0;
    const gastos = filas[0] ? numero(filas[0], 'gastos') : 0;
    return {
      mes,
      ingresosCentavos: ingresos,
      gastosCentavos: gastos,
      balanceCentavos: ingresos - gastos,
      presupuestoCentavos: presupuesto,
      restanteCentavos: presupuesto - gastos,
      porcentajePresupuesto:
        presupuesto > 0 ? Math.min(1, Math.max(0, gastos / presupuesto)) : 0,
    };
  }

  async obtenerPresupuesto(mes: string): Promise<number> {
    const filas = await this.db.consultar<Fila>(
      'SELECT monto_centavos FROM presupuesto WHERE mes = ? LIMIT 1;',
      [mes],
    );
    return filas[0] ? numero(filas[0], 'monto_centavos') : 0;
  }

  async guardarPresupuesto(mes: string, montoCentavos: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `INSERT INTO presupuesto (uuid, mes, monto_centavos, creado_en, actualizado_en)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(mes) DO UPDATE SET
         monto_centavos = excluded.monto_centavos,
         actualizado_en = excluded.actualizado_en;`,
      [nuevoUuid(), mes, Math.max(0, Math.round(montoCentavos)), ahora, ahora],
    );
  }

  async sincronizarGastoPartido(
    partidoId: number,
    fecha: string,
    montoCentavos: number,
    descripcion: string,
  ): Promise<void> {
    const existente = await this.db.consultar<Fila>(
      `SELECT id FROM financiamiento
       WHERE partido_id = ? AND tipo = 1 AND eliminado = 0 LIMIT 1;`,
      [partidoId],
    );
    const ahora = ahoraIso();

    if (montoCentavos > 0) {
      if (existente[0]) {
        await this.db.ejecutar(
          `UPDATE financiamiento SET fecha = ?, descripcion = ?, monto_centavos = ?,
           actualizado_en = ? WHERE id = ?;`,
          [fecha, descripcion, montoCentavos, ahora, numero(existente[0], 'id')],
        );
        return;
      }
      await this.db.ejecutar(
        `INSERT INTO financiamiento (
          uuid, fecha, tipo, categoria, descripcion, monto_centavos, item_especifico,
          partido_id, eliminado, creado_en, actualizado_en
        ) VALUES (?, ?, 1, ?, ?, ?, NULL, ?, 0, ?, ?);`,
        [
          nuevoUuid(),
          fecha,
          CATEGORIA_PARTIDO,
          descripcion,
          montoCentavos,
          partidoId,
          ahora,
          ahora,
        ],
      );
      return;
    }

    if (existente[0]) {
      await this.db.ejecutar(
        'UPDATE financiamiento SET eliminado = 1, eliminado_en = ?, actualizado_en = ? WHERE id = ?;',
        [ahora, ahora, numero(existente[0], 'id')],
      );
    }
  }

  async purgarEliminados(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM financiamiento WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;',
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM financiamiento WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}
