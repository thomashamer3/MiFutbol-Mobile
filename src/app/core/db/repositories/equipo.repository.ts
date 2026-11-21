import { Injectable, inject } from '@angular/core';

import { CambiosEquipo, Equipo, NuevoEquipo } from '../../../shared/models/entidades';
import { haceDiasIso } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapEquipo } from '../mappers';

const COLUMNAS = `
  id, uuid, nombre, tipo, tipo_futbol, imagen_ruta, activa, eliminado,
  eliminado_en, creado_en, actualizado_en
`;

@Injectable({ providedIn: 'root' })
export class EquipoRepository {
  private readonly db = inject(DatabaseService);

  async listar(
    opciones: { incluirInactivos?: boolean; busqueda?: string } = {},
  ): Promise<Equipo[]> {
    const condiciones = ['eliminado = 0'];
    const valores: unknown[] = [];

    if (!opciones.incluirInactivos) {
      condiciones.push('activa = 1');
    }

    const busqueda = opciones.busqueda?.trim();
    if (busqueda) {
      condiciones.push('nombre LIKE ?');
      valores.push(`%${busqueda}%`);
    }

    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM equipo WHERE ${condiciones.join(' AND ')} ORDER BY nombre COLLATE NOCASE;`,
      valores,
    );
    return filas.map(mapEquipo);
  }

  async obtener(id: number): Promise<Equipo | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM equipo WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapEquipo(filas[0]) : null;
  }

  async crear(datos: NuevoEquipo): Promise<Equipo> {
    const ahora = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO equipo (
        uuid, nombre, tipo, tipo_futbol, imagen_ruta, activa, eliminado,
        creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [
        nuevoUuid(),
        datos.nombre,
        datos.tipo,
        datos.tipoFutbol,
        datos.imagenRuta ?? '',
        datos.activa === false ? 0 : 1,
        ahora,
        ahora,
      ],
    );

    const creado = resultado.ultimoId ? await this.obtener(resultado.ultimoId) : null;
    if (!creado) {
      throw new Error('No se pudo crear el equipo.');
    }
    return creado;
  }

  async actualizar(id: number, cambios: CambiosEquipo): Promise<Equipo> {
    const actual = await this.obtener(id);
    if (!actual) {
      throw new Error('El equipo no existe o está eliminado.');
    }

    const datos = { ...actual, ...cambios };
    await this.db.ejecutar(
      `UPDATE equipo SET nombre = ?, tipo = ?, tipo_futbol = ?, imagen_ruta = ?,
       activa = ?, actualizado_en = ? WHERE id = ? AND eliminado = 0;`,
      [
        datos.nombre,
        datos.tipo,
        datos.tipoFutbol,
        datos.imagenRuta,
        datos.activa ? 1 : 0,
        ahoraIso(),
        id,
      ],
    );

    const actualizado = await this.obtener(id);
    if (!actualizado) {
      throw new Error('No se pudo actualizar el equipo.');
    }
    return actualizado;
  }

  async cambiarActivo(id: number, activa: boolean): Promise<void> {
    await this.db.ejecutar(
      'UPDATE equipo SET activa = ?, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
      [activa ? 1 : 0, ahoraIso(), id],
    );
  }

  async eliminar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      'UPDATE equipo SET eliminado = 1, eliminado_en = ?, activa = 0, actualizado_en = ? WHERE id = ?;',
      [ahora, ahora, id],
    );
  }

  async restaurar(id: number): Promise<void> {
    await this.db.ejecutar(
      'UPDATE equipo SET eliminado = 0, eliminado_en = NULL, activa = 1, actualizado_en = ? WHERE id = ?;',
      [ahoraIso(), id],
    );
  }

  async listarPapelera(): Promise<Equipo[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM equipo WHERE eliminado = 1 ORDER BY eliminado_en DESC;`,
    );
    return filas.map(mapEquipo);
  }

  async purgarEliminados(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM equipo WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;',
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM equipo WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}