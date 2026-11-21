import { Injectable, inject } from '@angular/core';

import { CambiosLesion, Lesion, NuevaLesion } from '../../../shared/models/entidades';
import { haceDiasIso } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapLesion } from '../mappers';

const COLUMNAS = `
  id, uuid, tipo, descripcion, fecha, camiseta_id, partido_id, estado,
  recordatorio_id, eliminado, eliminado_en, creado_en, actualizado_en
`;

@Injectable({ providedIn: 'root' })
export class LesionRepository {
  private readonly db = inject(DatabaseService);

  async listar(): Promise<Lesion[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM lesion WHERE eliminado = 0 ORDER BY fecha DESC, id DESC;`,
    );
    return filas.map(mapLesion);
  }

  async obtener(id: number): Promise<Lesion | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM lesion WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapLesion(filas[0]) : null;
  }

  async crear(datos: NuevaLesion): Promise<Lesion> {
    const ahora = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO lesion (
        uuid, tipo, descripcion, fecha, camiseta_id, partido_id, estado,
        recordatorio_id, eliminado, creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [
        nuevoUuid(),
        datos.tipo,
        datos.descripcion,
        datos.fecha,
        datos.camisetaId ?? null,
        datos.partidoId ?? null,
        datos.estado ?? 'Activa',
        datos.recordatorioId ?? null,
        ahora,
        ahora,
      ],
    );
    const creada = resultado.ultimoId ? await this.obtener(resultado.ultimoId) : null;
    if (!creada) {
      throw new Error('No se pudo crear la lesión.');
    }
    return creada;
  }

  async actualizar(id: number, cambios: CambiosLesion): Promise<Lesion> {
    const actual = await this.obtener(id);
    if (!actual) {
      throw new Error('La lesión no existe o está eliminada.');
    }
    const datos = { ...actual, ...cambios };
    await this.db.ejecutar(
      `UPDATE lesion SET tipo = ?, descripcion = ?, fecha = ?, camiseta_id = ?,
       partido_id = ?, estado = ?, recordatorio_id = ?, actualizado_en = ?
       WHERE id = ? AND eliminado = 0;`,
      [
        datos.tipo,
        datos.descripcion,
        datos.fecha,
        datos.camisetaId,
        datos.partidoId,
        datos.estado,
        datos.recordatorioId,
        ahoraIso(),
        id,
      ],
    );
    const actualizada = await this.obtener(id);
    if (!actualizada) {
      throw new Error('No se pudo actualizar la lesión.');
    }
    return actualizada;
  }

  async eliminar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      'UPDATE lesion SET eliminado = 1, eliminado_en = ?, actualizado_en = ? WHERE id = ?;',
      [ahora, ahora, id],
    );
  }

  async restaurar(id: number): Promise<void> {
    await this.db.ejecutar(
      'UPDATE lesion SET eliminado = 0, eliminado_en = NULL, actualizado_en = ? WHERE id = ?;',
      [ahoraIso(), id],
    );
  }

  async listarPapelera(): Promise<Lesion[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM lesion WHERE eliminado = 1 ORDER BY eliminado_en DESC;`,
    );
    return filas.map(mapLesion);
  }

  async purgarEliminadas(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM lesion WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;',
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM lesion WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}
