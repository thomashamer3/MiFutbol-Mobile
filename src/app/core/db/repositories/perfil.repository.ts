import { Injectable, inject } from '@angular/core';

import { CambiosPerfil, Perfil } from '../../../shared/models/entidades';
import { ahoraIso, nuevoUuid } from '../../utils/ids';
import { DatabaseService } from '../database.service';
import { Fila, mapPerfil } from '../mappers';

const COLUMNAS = `
  id, uuid, nombre, avatar_ruta, posicion, pie_habil, altura_cm, peso_kg,
  password_salt, password_hash, creado_en, actualizado_en
`;

@Injectable({ providedIn: 'root' })
export class PerfilRepository {
  private readonly db = inject(DatabaseService);

  async obtener(): Promise<Perfil | null> {
    const filas = await this.db.consultar<Fila>(
      `SELECT ${COLUMNAS} FROM perfil ORDER BY id ASC LIMIT 1;`,
    );
    return filas[0] ? mapPerfil(filas[0]) : null;
  }

  async guardar(cambios: CambiosPerfil): Promise<Perfil> {
    const actual = await this.obtener();
    if (!actual) {
      return this.crear(cambios);
    }

    const datos = { ...actual, ...cambios };
    await this.db.ejecutar(
      `UPDATE perfil SET
        nombre = ?, avatar_ruta = ?, posicion = ?, pie_habil = ?, altura_cm = ?, peso_kg = ?,
        actualizado_en = ?
       WHERE id = ?;`,
      [
        datos.nombre,
        datos.avatarRuta,
        datos.posicion,
        datos.pieHabil,
        datos.alturaCm,
        datos.pesoKg,
        ahoraIso(),
        actual.id,
      ],
    );

    const actualizado = await this.obtener();
    if (!actualizado) {
      throw new Error('No se pudo actualizar el perfil.');
    }
    return actualizado;
  }

  async guardarPassword(salt: string, hash: string): Promise<void> {
    const actual = await this.obtener();
    if (!actual) {
      throw new Error('Primero creá el perfil.');
    }
    await this.db.ejecutar(
      'UPDATE perfil SET password_salt = ?, password_hash = ?, actualizado_en = ? WHERE id = ?;',
      [salt, hash, ahoraIso(), actual.id],
    );
  }

  async borrarPassword(): Promise<void> {
    const actual = await this.obtener();
    if (!actual) {
      return;
    }
    await this.db.ejecutar(
      "UPDATE perfil SET password_salt = '', password_hash = '', actualizado_en = ? WHERE id = ?;",
      [ahoraIso(), actual.id],
    );
  }

  private async crear(cambios: CambiosPerfil): Promise<Perfil> {
    const ahora = ahoraIso();
    await this.db.ejecutar(
      `INSERT INTO perfil (
        uuid, nombre, avatar_ruta, posicion, pie_habil, altura_cm, peso_kg,
        password_salt, password_hash, creado_en, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '', ?, ?);`,
      [
        nuevoUuid(),
        cambios.nombre?.trim() || 'Jugador',
        cambios.avatarRuta ?? '',
        cambios.posicion ?? '',
        cambios.pieHabil ?? '',
        cambios.alturaCm ?? null,
        cambios.pesoKg ?? null,
        ahora,
        ahora,
      ],
    );

    const creado = await this.obtener();
    if (!creado) {
      throw new Error('No se pudo crear el perfil.');
    }
    return creado;
  }
}
