import { Injectable, inject } from '@angular/core';

import {
  CambiosRecordatorio,
  NuevoRecordatorio,
  Recordatorio,
} from '../../../shared/models/entidades';
import { haceDiasIso, siguienteFechaRecurrencia } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapRecordatorio } from '../mappers';

const COLUMNAS = `
  id, uuid, titulo, descripcion, fecha_hora, tematica, recurrente, completado,
  notificacion_id, eliminado, eliminado_en, creado_en, actualizado_en
`;

@Injectable({ providedIn: 'root' })
export class RecordatorioRepository {
  private readonly db = inject(DatabaseService);

  async listar(incluirCompletados = false): Promise<Recordatorio[]> {
    const condiciones = ['eliminado = 0'];
    if (!incluirCompletados) {
      condiciones.push('completado = 0');
    }
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM recordatorio
       WHERE ${condiciones.join(' AND ')}
       ORDER BY fecha_hora ASC, id ASC;`,
    );
    return filas.map(mapRecordatorio);
  }

  async obtener(id: number): Promise<Recordatorio | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM recordatorio WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapRecordatorio(filas[0]) : null;
  }

  async crear(datos: NuevoRecordatorio): Promise<Recordatorio> {
    const ahora = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO recordatorio (
        uuid, titulo, descripcion, fecha_hora, tematica, recurrente, completado,
        notificacion_id, eliminado, creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, 0, '', 0, ?, ?);`,
      [
        nuevoUuid(),
        datos.titulo,
        datos.descripcion ?? '',
        datos.fechaHora,
        datos.tematica ?? '',
        datos.recurrente ?? '',
        ahora,
        ahora,
      ],
    );
    const creado = resultado.ultimoId ? await this.obtener(resultado.ultimoId) : null;
    if (!creado) {
      throw new Error('No se pudo crear el recordatorio.');
    }
    return creado;
  }

  async actualizar(id: number, cambios: CambiosRecordatorio): Promise<Recordatorio> {
    const actual = await this.obtener(id);
    if (!actual) {
      throw new Error('El recordatorio no existe.');
    }
    const datos = { ...actual, ...cambios };
    await this.db.ejecutar(
      `UPDATE recordatorio SET titulo = ?, descripcion = ?, fecha_hora = ?, tematica = ?,
       recurrente = ?, completado = ?, notificacion_id = ?, actualizado_en = ?
       WHERE id = ? AND eliminado = 0;`,
      [
        datos.titulo,
        datos.descripcion,
        datos.fechaHora,
        datos.tematica,
        datos.recurrente,
        datos.completado ? 1 : 0,
        datos.notificacionId,
        ahoraIso(),
        id,
      ],
    );
    const actualizado = await this.obtener(id);
    if (!actualizado) {
      throw new Error('No se pudo actualizar el recordatorio.');
    }
    return actualizado;
  }

  async completar(id: number): Promise<Recordatorio | null> {
    const actual = await this.obtener(id);
    if (!actual) {
      return null;
    }
    const ahora = ahoraIso();
    const siguienteFecha = siguienteFechaRecurrencia(
      actual.fechaHora,
      actual.recurrente,
    );
    let siguienteId: number | null = null;

    await this.db.transaccion(async () => {
      await this.db.ejecutar(
        'UPDATE recordatorio SET completado = 1, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
        [ahora, id],
      );
      if (siguienteFecha) {
        const resultado = await this.db.ejecutar(
          `INSERT INTO recordatorio (
            uuid, titulo, descripcion, fecha_hora, tematica, recurrente, completado,
            notificacion_id, eliminado, creado_en, actualizado_en
          ) VALUES (?, ?, ?, ?, ?, ?, 0, '', 0, ?, ?);`,
          [
            nuevoUuid(),
            actual.titulo,
            actual.descripcion,
            siguienteFecha,
            actual.tematica,
            actual.recurrente,
            ahora,
            ahora,
          ],
        );
        siguienteId = resultado.ultimoId;
      }
    });

    return siguienteId ? this.obtener(siguienteId) : null;
  }

  async eliminar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      'UPDATE recordatorio SET eliminado = 1, eliminado_en = ?, actualizado_en = ? WHERE id = ?;',
      [ahora, ahora, id],
    );
  }

  async restaurar(id: number): Promise<void> {
    await this.db.ejecutar(
      'UPDATE recordatorio SET eliminado = 0, eliminado_en = NULL, actualizado_en = ? WHERE id = ?;',
      [ahoraIso(), id],
    );
  }

  async listarPapelera(): Promise<Recordatorio[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM recordatorio WHERE eliminado = 1 ORDER BY eliminado_en DESC;`,
    );
    return filas.map(mapRecordatorio);
  }

  async purgarEliminados(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM recordatorio WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;',
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM recordatorio WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}
