import { Injectable, inject } from '@angular/core';

import { Botin, CambiosBotin, NuevoBotin } from '../../../shared/models/entidades';
import { haceDiasIso } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapBotin, numero } from '../mappers';

const COLUMNAS = `
  id, uuid, nombre, marca, modelo, talla, superficie, estado_fisico, fecha_compra,
  costo_centavos, imagen_ruta, predeterminado, sorteada, activa, eliminado,
  eliminado_en, creado_en, actualizado_en
`;

@Injectable({ providedIn: 'root' })
export class BotinRepository {
  private readonly db = inject(DatabaseService);

  async listar(
    opciones: { incluirInactivos?: boolean; busqueda?: string } = {},
  ): Promise<Botin[]> {
    const condiciones = ['eliminado = 0'];
    const valores: unknown[] = [];

    if (!opciones.incluirInactivos) {
      condiciones.push('activa = 1');
    }
    const busqueda = opciones.busqueda?.trim();
    if (busqueda) {
      condiciones.push('(nombre LIKE ? OR marca LIKE ? OR modelo LIKE ?)');
      const patron = `%${busqueda}%`;
      valores.push(patron, patron, patron);
    }

    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM botin WHERE ${condiciones.join(' AND ')} ORDER BY nombre COLLATE NOCASE;`,
      valores,
    );
    return filas.map(mapBotin);
  }

  async obtener(id: number): Promise<Botin | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM botin WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapBotin(filas[0]) : null;
  }

  async obtenerPredeterminado(): Promise<Botin | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM botin
       WHERE predeterminado = 1 AND activa = 1 AND eliminado = 0 LIMIT 1;`,
    );
    return filas[0] ? mapBotin(filas[0]) : null;
  }

  async crear(datos: NuevoBotin): Promise<Botin> {
    const ahora = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO botin (
        uuid, nombre, marca, modelo, talla, superficie, estado_fisico, fecha_compra,
        costo_centavos, imagen_ruta, predeterminado, sorteada, activa, eliminado,
        creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, ?);`,
      [
        nuevoUuid(),
        datos.nombre,
        datos.marca ?? '',
        datos.modelo ?? '',
        datos.talla ?? '',
        datos.superficie ?? '',
        datos.estadoFisico ?? '',
        datos.fechaCompra ?? '',
        datos.costoCentavos ?? 0,
        datos.imagenRuta ?? '',
        datos.activa === false ? 0 : 1,
        ahora,
        ahora,
      ],
    );
    const creado = resultado.ultimoId ? await this.obtener(resultado.ultimoId) : null;
    if (!creado) {
      throw new Error('No se pudo crear el botín.');
    }
    return creado;
  }

  async actualizar(id: number, cambios: CambiosBotin): Promise<Botin> {
    const actual = await this.obtener(id);
    if (!actual) {
      throw new Error('El botín no existe o está eliminado.');
    }
    const datos = { ...actual, ...cambios };
    await this.db.ejecutar(
      `UPDATE botin SET nombre = ?, marca = ?, modelo = ?, talla = ?, superficie = ?,
       estado_fisico = ?, fecha_compra = ?, costo_centavos = ?, imagen_ruta = ?, activa = ?,
       actualizado_en = ? WHERE id = ? AND eliminado = 0;`,
      [
        datos.nombre,
        datos.marca,
        datos.modelo,
        datos.talla,
        datos.superficie,
        datos.estadoFisico,
        datos.fechaCompra,
        datos.costoCentavos,
        datos.imagenRuta,
        datos.activa ? 1 : 0,
        ahoraIso(),
        id,
      ],
    );
    const actualizado = await this.obtener(id);
    if (!actualizado) {
      throw new Error('No se pudo actualizar el botín.');
    }
    return actualizado;
  }

  async establecerPredeterminado(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.transaccion(async () => {
      await this.db.ejecutar(
        'UPDATE botin SET predeterminado = 0, actualizado_en = ? WHERE predeterminado = 1;',
        [ahora],
      );
      await this.db.ejecutar(
        'UPDATE botin SET predeterminado = 1, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
        [ahora, id],
      );
    });
  }

  async sortear(): Promise<Botin | null> {
    return this.db.transaccion(async () => {
      let filas = await this.db.consultar<Fila>(
        `SELECT id FROM botin WHERE activa = 1 AND eliminado = 0 AND sorteada = 0
         ORDER BY RANDOM() LIMIT 1;`,
      );
      if (!filas[0]) {
        await this.db.ejecutar(
          'UPDATE botin SET sorteada = 0, actualizado_en = ? WHERE activa = 1 AND eliminado = 0;',
          [ahoraIso()],
        );
        filas = await this.db.consultar<Fila>(
          'SELECT id FROM botin WHERE activa = 1 AND eliminado = 0 ORDER BY RANDOM() LIMIT 1;',
        );
      }
      const id = filas[0] ? numero(filas[0], 'id') : 0;
      if (!id) {
        return null;
      }
      await this.db.ejecutar(
        'UPDATE botin SET sorteada = 1, actualizado_en = ? WHERE id = ?;',
        [ahoraIso(), id],
      );
      return this.obtener(id);
    });
  }

  async reiniciarSorteo(): Promise<void> {
    await this.db.ejecutar(
      'UPDATE botin SET sorteada = 0, actualizado_en = ? WHERE activa = 1 AND eliminado = 0;',
      [ahoraIso()],
    );
  }

  async cambiarActivo(id: number, activo: boolean): Promise<void> {
    await this.db.ejecutar(
      'UPDATE botin SET activa = ?, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
      [activo ? 1 : 0, ahoraIso(), id],
    );
  }

  async eliminar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `UPDATE botin SET eliminado = 1, eliminado_en = ?, activa = 0, predeterminado = 0,
       actualizado_en = ? WHERE id = ?;`,
      [ahora, ahora, id],
    );
  }

  async restaurar(id: number): Promise<void> {
    await this.db.ejecutar(
      'UPDATE botin SET eliminado = 0, eliminado_en = NULL, activa = 1, actualizado_en = ? WHERE id = ?;',
      [ahoraIso(), id],
    );
  }

  async listarPapelera(): Promise<Botin[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM botin WHERE eliminado = 1 ORDER BY eliminado_en DESC;`,
    );
    return filas.map(mapBotin);
  }

  async purgarEliminados(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM botin WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;',
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM botin WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}
