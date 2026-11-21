import { Injectable, inject } from '@angular/core';

import { CambiosCancha, Cancha, NuevaCancha } from '../../../shared/models/entidades';
import { haceDiasIso } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapCancha } from '../mappers';

const COLUMNAS = `
  id, uuid, nombre, telefono, direccion, localidad, latitud, longitud,
  tipo_cancha, superficie, techada_estado, tiene_iluminacion,
  horario_apertura_min, horario_cierre_min, precio_hora_dia_centavos,
  precio_hora_noche_centavos, tiene_vestuarios, tiene_duchas, tiene_buffet,
  tiene_estacionamiento, cantidad_canchas, tiene_grabacion, estado, descripcion,
  imagen_ruta, activa, eliminado, eliminado_en, creado_en, actualizado_en
`;

@Injectable({ providedIn: 'root' })
export class CanchaRepository {
  private readonly db = inject(DatabaseService);

  async listar(opciones: { incluirInactivas?: boolean; busqueda?: string } = {}): Promise<Cancha[]> {
    const condiciones = ['eliminado = 0'];
    const valores: unknown[] = [];

    if (!opciones.incluirInactivas) {
      condiciones.push('activa = 1');
    }

    const busqueda = opciones.busqueda?.trim();
    if (busqueda) {
      condiciones.push('(nombre LIKE ? OR localidad LIKE ? OR direccion LIKE ?)');
      const patron = `%${busqueda}%`;
      valores.push(patron, patron, patron);
    }

    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM cancha WHERE ${condiciones.join(' AND ')} ORDER BY nombre COLLATE NOCASE;`,
      valores,
    );
    return filas.map(mapCancha);
  }

  async obtener(id: number): Promise<Cancha | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM cancha WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapCancha(filas[0]) : null;
  }

  async crear(datos: NuevaCancha): Promise<Cancha> {
    const ahora = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO cancha (
        uuid, nombre, telefono, direccion, localidad, latitud, longitud,
        tipo_cancha, superficie, techada_estado, tiene_iluminacion,
        horario_apertura_min, horario_cierre_min, precio_hora_dia_centavos,
        precio_hora_noche_centavos, tiene_vestuarios, tiene_duchas, tiene_buffet,
        tiene_estacionamiento, cantidad_canchas, tiene_grabacion, estado, descripcion,
        imagen_ruta, activa, eliminado, creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [
        nuevoUuid(),
        datos.nombre,
        datos.telefono ?? '',
        datos.direccion ?? '',
        datos.localidad ?? '',
        datos.latitud ?? null,
        datos.longitud ?? null,
        datos.tipoCancha ?? '',
        datos.superficie ?? '',
        datos.techadaEstado ?? 'NO SE',
        datos.tieneIluminacion ? 1 : 0,
        datos.horarioAperturaMin ?? -1,
        datos.horarioCierreMin ?? -1,
        datos.precioHoraDiaCentavos ?? 0,
        datos.precioHoraNocheCentavos ?? 0,
        datos.tieneVestuarios ? 1 : 0,
        datos.tieneDuchas ? 1 : 0,
        datos.tieneBuffet ? 1 : 0,
        datos.tieneEstacionamiento ? 1 : 0,
        datos.cantidadCanchas ?? 1,
        datos.tieneGrabacion ? 1 : 0,
        datos.estado ?? '',
        datos.descripcion ?? '',
        datos.imagenRuta ?? '',
        datos.activa === false ? 0 : 1,
        ahora,
        ahora,
      ],
    );

    const creada = resultado.ultimoId ? await this.obtener(resultado.ultimoId) : null;
    if (!creada) {
      throw new Error('No se pudo crear la cancha.');
    }
    return creada;
  }

  async actualizar(id: number, cambios: CambiosCancha): Promise<Cancha> {
    const actual = await this.obtener(id);
    if (!actual) {
      throw new Error('La cancha no existe o está eliminada.');
    }

    const datos = { ...actual, ...cambios };
    await this.db.ejecutar(
      `UPDATE cancha SET
        nombre = ?, telefono = ?, direccion = ?, localidad = ?, latitud = ?, longitud = ?,
        tipo_cancha = ?, superficie = ?, techada_estado = ?, tiene_iluminacion = ?,
        horario_apertura_min = ?, horario_cierre_min = ?, precio_hora_dia_centavos = ?,
        precio_hora_noche_centavos = ?, tiene_vestuarios = ?, tiene_duchas = ?,
        tiene_buffet = ?, tiene_estacionamiento = ?, cantidad_canchas = ?,
        tiene_grabacion = ?, estado = ?, descripcion = ?, imagen_ruta = ?, activa = ?,
        actualizado_en = ?
      WHERE id = ? AND eliminado = 0;`,
      [
        datos.nombre,
        datos.telefono,
        datos.direccion,
        datos.localidad,
        datos.latitud,
        datos.longitud,
        datos.tipoCancha,
        datos.superficie,
        datos.techadaEstado,
        datos.tieneIluminacion ? 1 : 0,
        datos.horarioAperturaMin,
        datos.horarioCierreMin,
        datos.precioHoraDiaCentavos,
        datos.precioHoraNocheCentavos,
        datos.tieneVestuarios ? 1 : 0,
        datos.tieneDuchas ? 1 : 0,
        datos.tieneBuffet ? 1 : 0,
        datos.tieneEstacionamiento ? 1 : 0,
        datos.cantidadCanchas,
        datos.tieneGrabacion ? 1 : 0,
        datos.estado,
        datos.descripcion,
        datos.imagenRuta,
        datos.activa ? 1 : 0,
        ahoraIso(),
        id,
      ],
    );

    const actualizada = await this.obtener(id);
    if (!actualizada) {
      throw new Error('No se pudo actualizar la cancha.');
    }
    return actualizada;
  }

  async cambiarActiva(id: number, activa: boolean): Promise<void> {
    await this.db.ejecutar(
      'UPDATE cancha SET activa = ?, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
      [activa ? 1 : 0, ahoraIso(), id],
    );
  }

  async eliminar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      'UPDATE cancha SET eliminado = 1, eliminado_en = ?, activa = 0, actualizado_en = ? WHERE id = ?;',
      [ahora, ahora, id],
    );
  }

  async restaurar(id: number): Promise<void> {
    await this.db.ejecutar(
      'UPDATE cancha SET eliminado = 0, eliminado_en = NULL, activa = 1, actualizado_en = ? WHERE id = ?;',
      [ahoraIso(), id],
    );
  }

  async listarPapelera(): Promise<Cancha[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM cancha WHERE eliminado = 1 ORDER BY eliminado_en DESC;`,
    );
    return filas.map(mapCancha);
  }

  async purgarEliminadas(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM cancha WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;',
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async hayActivas(): Promise<boolean> {
    const filas = await this.db.consultar<Fila>(
      'SELECT id FROM cancha WHERE activa = 1 AND eliminado = 0 LIMIT 1;',
    );
    return filas.length > 0;
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM cancha WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}