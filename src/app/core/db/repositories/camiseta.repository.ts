import { Injectable, inject } from '@angular/core';

import { CambiosCamiseta, Camiseta, NuevaCamiseta } from '../../../shared/models/entidades';
import { haceDiasIso } from '../../utils/fechas';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapCamiseta, numero } from '../mappers';

const COLUMNAS = `
  id, uuid, nombre, color_principal, color_secundario, marca, modelo, temporada,
  estado_fisico, fecha_compra, costo_centavos, observaciones, proveedor,
  fue_regalo, regalo_de, imagen_ruta, predeterminada, sorteada, activa,
  eliminado, eliminado_en, creado_en, actualizado_en
`;

export interface EstadisticasCamiseta {
  partidos: number;
  goles: number;
  asistencias: number;
  victorias: number;
  empates: number;
  derrotas: number;
}

export interface UsoCamisetaPorMes {
  mes: string;
  partidos: number;
}

@Injectable({ providedIn: 'root' })
export class CamisetaRepository {
  private readonly db = inject(DatabaseService);

  async listar(
    opciones: { incluirInactivas?: boolean; busqueda?: string } = {},
  ): Promise<Camiseta[]> {
    const condiciones = ['eliminado = 0'];
    const valores: unknown[] = [];

    if (!opciones.incluirInactivas) {
      condiciones.push('activa = 1');
    }

    const busqueda = opciones.busqueda?.trim();
    if (busqueda) {
      condiciones.push('(nombre LIKE ? OR marca LIKE ? OR modelo LIKE ?)');
      const patron = `%${busqueda}%`;
      valores.push(patron, patron, patron);
    }

    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM camiseta WHERE ${condiciones.join(' AND ')} ORDER BY nombre COLLATE NOCASE;`,
      valores,
    );
    return filas.map(mapCamiseta);
  }

  async obtener(id: number): Promise<Camiseta | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM camiseta WHERE id = ? AND eliminado = 0 LIMIT 1;`,
      [id],
    );
    return filas[0] ? mapCamiseta(filas[0]) : null;
  }

  async obtenerPredeterminada(): Promise<Camiseta | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM camiseta
       WHERE predeterminada = 1 AND activa = 1 AND eliminado = 0 LIMIT 1;`,
    );
    return filas[0] ? mapCamiseta(filas[0]) : null;
  }

  async crear(datos: NuevaCamiseta): Promise<Camiseta> {
    const ahora = ahoraIso();
    const resultado = await this.db.ejecutar(
      `INSERT INTO camiseta (
        uuid, nombre, color_principal, color_secundario, marca, modelo, temporada,
        estado_fisico, fecha_compra, costo_centavos, observaciones, proveedor,
        fue_regalo, regalo_de, imagen_ruta, predeterminada, sorteada, activa,
        eliminado, creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, ?);`,
      [
        nuevoUuid(),
        datos.nombre,
        datos.colorPrincipal ?? '',
        datos.colorSecundario ?? '',
        datos.marca ?? '',
        datos.modelo ?? '',
        datos.temporada ?? '',
        datos.estadoFisico ?? '',
        datos.fechaCompra ?? '',
        datos.costoCentavos ?? 0,
        datos.observaciones ?? '',
        datos.proveedor ?? '',
        datos.fueRegalo ? 1 : 0,
        datos.regaloDe ?? '',
        datos.imagenRuta ?? '',
        datos.activa === false ? 0 : 1,
        ahora,
        ahora,
      ],
    );

    const creada = resultado.ultimoId ? await this.obtener(resultado.ultimoId) : null;
    if (!creada) {
      throw new Error('No se pudo crear la camiseta.');
    }
    return creada;
  }

  async actualizar(id: number, cambios: CambiosCamiseta): Promise<Camiseta> {
    // Leer, combinar y escribir en una sola transacción: otra escritura no se cuela en medio.
    return this.db.transaccion(async () => {
      const actual = await this.obtener(id);
      if (!actual) {
        throw new Error('La camiseta no existe o está eliminada.');
      }

      const datos = { ...actual, ...cambios };
      await this.db.ejecutar(
        `UPDATE camiseta SET
          nombre = ?, color_principal = ?, color_secundario = ?, marca = ?, modelo = ?,
          temporada = ?, estado_fisico = ?, fecha_compra = ?, costo_centavos = ?,
          observaciones = ?, proveedor = ?, fue_regalo = ?, regalo_de = ?, imagen_ruta = ?,
          activa = ?, actualizado_en = ?
        WHERE id = ? AND eliminado = 0;`,
        [
          datos.nombre,
          datos.colorPrincipal,
          datos.colorSecundario,
          datos.marca,
          datos.modelo,
          datos.temporada,
          datos.estadoFisico,
          datos.fechaCompra,
          datos.costoCentavos,
          datos.observaciones,
          datos.proveedor,
          datos.fueRegalo ? 1 : 0,
          datos.regaloDe,
          datos.imagenRuta,
          datos.activa ? 1 : 0,
          ahoraIso(),
          id,
        ],
      );

      const actualizada = await this.obtener(id);
      if (!actualizada) {
        throw new Error('No se pudo actualizar la camiseta.');
      }
      return actualizada;
    });
  }

  async establecerPredeterminada(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.transaccion(async () => {
      await this.db.ejecutar(
        'UPDATE camiseta SET predeterminada = 0, actualizado_en = ? WHERE predeterminada = 1;',
        [ahora],
      );
      await this.db.ejecutar(
        'UPDATE camiseta SET predeterminada = 1, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
        [ahora, id],
      );
    });
  }

  async quitarPredeterminada(): Promise<void> {
    await this.db.ejecutar(
      'UPDATE camiseta SET predeterminada = 0, actualizado_en = ? WHERE predeterminada = 1;',
      [ahoraIso()],
    );
  }

  async sortear(): Promise<Camiseta | null> {
    return this.db.transaccion(async () => {
      let filas = await this.db.consultar<Fila>(
        `SELECT id FROM camiseta
         WHERE activa = 1 AND eliminado = 0 AND sorteada = 0
         ORDER BY RANDOM() LIMIT 1;`,
      );

      if (!filas[0]) {
        await this.db.ejecutar(
          'UPDATE camiseta SET sorteada = 0, actualizado_en = ? WHERE activa = 1 AND eliminado = 0;',
          [ahoraIso()],
        );
        filas = await this.db.consultar<Fila>(
          `SELECT id FROM camiseta
           WHERE activa = 1 AND eliminado = 0
           ORDER BY RANDOM() LIMIT 1;`,
        );
      }

      const id = filas[0] ? numero(filas[0], 'id') : 0;
      if (!id) {
        return null;
      }

      await this.db.ejecutar(
        'UPDATE camiseta SET sorteada = 1, actualizado_en = ? WHERE id = ?;',
        [ahoraIso(), id],
      );
      return this.obtener(id);
    });
  }

  async reiniciarSorteo(): Promise<void> {
    await this.db.ejecutar(
      'UPDATE camiseta SET sorteada = 0, actualizado_en = ? WHERE activa = 1 AND eliminado = 0;',
      [ahoraIso()],
    );
  }

  async cambiarActiva(id: number, activa: boolean): Promise<void> {
    await this.db.ejecutar(
      'UPDATE camiseta SET activa = ?, actualizado_en = ? WHERE id = ? AND eliminado = 0;',
      [activa ? 1 : 0, ahoraIso(), id],
    );
  }

  async eliminar(id: number): Promise<void> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `UPDATE camiseta SET eliminado = 1, eliminado_en = ?, activa = 0,
       predeterminada = 0, actualizado_en = ? WHERE id = ?;`,
      [ahora, ahora, id],
    );
  }

  async restaurar(id: number): Promise<void> {
    await this.db.ejecutar(
      'UPDATE camiseta SET eliminado = 0, eliminado_en = NULL, activa = 1, actualizado_en = ? WHERE id = ?;',
      [ahoraIso(), id],
    );
  }

  async listarPapelera(): Promise<Camiseta[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM camiseta WHERE eliminado = 1 ORDER BY eliminado_en DESC;`,
    );
    return filas.map(mapCamiseta);
  }

  async purgarEliminadas(dias = 30): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM camiseta WHERE eliminado = 1 AND eliminado_en IS NOT NULL AND eliminado_en < ?;',
      [haceDiasIso(dias)],
    );
    return resultado.cambios;
  }

  async estadisticas(id: number): Promise<EstadisticasCamiseta> {
    const filas = await this.db.consultar<Fila>(
      `SELECT
        COUNT(*) AS partidos,
        COALESCE(SUM(goles), 0) AS goles,
        COALESCE(SUM(asistencias), 0) AS asistencias,
        COALESCE(SUM(CASE WHEN resultado = 1 THEN 1 ELSE 0 END), 0) AS victorias,
        COALESCE(SUM(CASE WHEN resultado = 2 THEN 1 ELSE 0 END), 0) AS empates,
        COALESCE(SUM(CASE WHEN resultado = 3 THEN 1 ELSE 0 END), 0) AS derrotas
       FROM partido
       WHERE camiseta_id = ? AND eliminado = 0 AND estado = 'finalizado';`,
      [id],
    );
    const fila = filas[0];
    return {
      partidos: fila ? numero(fila, 'partidos') : 0,
      goles: fila ? numero(fila, 'goles') : 0,
      asistencias: fila ? numero(fila, 'asistencias') : 0,
      victorias: fila ? numero(fila, 'victorias') : 0,
      empates: fila ? numero(fila, 'empates') : 0,
      derrotas: fila ? numero(fila, 'derrotas') : 0,
    };
  }

  async hayActivas(): Promise<boolean> {
    const filas = await this.db.consultar<Fila>(
      'SELECT id FROM camiseta WHERE activa = 1 AND eliminado = 0 LIMIT 1;',
    );
    return filas.length > 0;
  }

  async usoPorMes(id: number): Promise<UsoCamisetaPorMes[]> {
    const filas = await this.db.consultar<Fila>(
      `SELECT substr(fecha_hora, 1, 7) AS mes, COUNT(*) AS partidos
       FROM partido
       WHERE camiseta_id = ? AND eliminado = 0 AND estado = 'finalizado'
       GROUP BY mes
       ORDER BY mes DESC
       LIMIT 24;`,
      [id],
    );
    // Los últimos 24 meses, devueltos en orden cronológico para el gráfico.
    return filas
      .map((fila) => ({
        mes: typeof fila['mes'] === 'string' ? fila['mes'] : String(fila['mes'] ?? ''),
        partidos: Number(fila['partidos'] ?? 0),
      }))
      .reverse();
  }

  async borrarDefinitivo(id: number): Promise<number> {
    const resultado = await this.db.ejecutar(
      'DELETE FROM camiseta WHERE id = ? AND eliminado = 1;',
      [id],
    );
    return resultado.cambios;
  }
}