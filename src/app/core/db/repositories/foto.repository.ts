import { Injectable, inject } from '@angular/core';

import { EntidadFoto, Foto, NuevaFoto } from '../../../shared/models/entidades';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapFoto } from '../mappers';

const COLUMNAS = `
  id, uuid, entidad_tipo, entidad_id, ruta, thumb_ruta, ancho, alto, bytes, creado_en
`;

@Injectable({ providedIn: 'root' })
export class FotoRepository {
  private readonly db = inject(DatabaseService);

  async listar(entidadTipo: EntidadFoto, entidadId: number): Promise<Foto[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM foto
       WHERE entidad_tipo = ? AND entidad_id = ?
       ORDER BY creado_en ASC;`,
      [entidadTipo, entidadId],
    );
    return filas.map(mapFoto);
  }

  async listarTodas(): Promise<Foto[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM foto ORDER BY creado_en DESC;`,
    );
    return filas.map(mapFoto);
  }

  async listarPorEntidades(
    entidadTipo: EntidadFoto,
    ids: readonly number[],
  ): Promise<Foto[]> {
    if (ids.length === 0) {
      return [];
    }

    const marcadores = ids.map(() => '?').join(', ');
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS}
       FROM foto
       WHERE entidad_tipo = ? AND entidad_id IN (${marcadores})
       ORDER BY entidad_id ASC, creado_en ASC, id ASC;`,
      [entidadTipo, ...ids],
    );
    return filas.map(mapFoto);
  }

  async primerasPorEntidad(
    entidadTipo: EntidadFoto,
    ids: readonly number[],
  ): Promise<Foto[]> {
    if (ids.length === 0) {
      return [];
    }

    const marcadores = ids.map(() => '?').join(', ');
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS}
       FROM foto f
       WHERE f.entidad_tipo = ?
         AND f.entidad_id IN (${marcadores})
         AND f.id = (
           SELECT MIN(f2.id) FROM foto f2
           WHERE f2.entidad_tipo = f.entidad_tipo AND f2.entidad_id = f.entidad_id
         );`,
      [entidadTipo, ...ids],
    );
    return filas.map(mapFoto);
  }

  async crear(datos: NuevaFoto): Promise<Foto> {
    const creadoEn = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO foto (
        uuid, entidad_tipo, entidad_id, ruta, thumb_ruta, ancho, alto, bytes, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        datos.uuid || nuevoUuid(),
        datos.entidadTipo,
        datos.entidadId,
        datos.ruta,
        datos.thumbRuta,
        datos.ancho,
        datos.alto,
        datos.bytes,
        creadoEn,
      ],
    );

    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM foto WHERE id = ? LIMIT 1;`,
      [resultado.ultimoId],
    );
    if (!filas[0]) {
      throw new Error('No se pudo guardar la foto.');
    }
    return mapFoto(filas[0]);
  }

  async eliminar(id: number): Promise<void> {
    await this.db.ejecutar('DELETE FROM foto WHERE id = ?;', [id]);
  }

  async eliminarPorEntidad(entidadTipo: EntidadFoto, entidadId: number): Promise<void> {
    await this.db.ejecutar(
      'DELETE FROM foto WHERE entidad_tipo = ? AND entidad_id = ?;',
      [entidadTipo, entidadId],
    );
  }

  async contar(entidadTipo: EntidadFoto, entidadId: number): Promise<number> {
    const filas = await this.db.consultar<Fila>(
      'SELECT COUNT(*) AS total FROM foto WHERE entidad_tipo = ? AND entidad_id = ?;',
      [entidadTipo, entidadId],
    );
    const valor = filas[0]?.['total'];
    return typeof valor === 'number' ? valor : Number(valor ?? 0);
  }
}
