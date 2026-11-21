import { Injectable, inject } from '@angular/core';

import { FotoRepository } from '../db/repositories/foto.repository';
import { EntidadFoto } from '../../shared/models/entidades';
import { PhotoService } from './photo.service';

@Injectable({ providedIn: 'root' })
export class ThumbnailService {
  private readonly fotos = inject(FotoRepository);
  private readonly photoService = inject(PhotoService);

  async cargar(
    entidadTipo: EntidadFoto,
    ids: readonly number[],
  ): Promise<Record<number, string>> {
    if (ids.length === 0) {
      return {};
    }

    try {
      const fotos = await this.fotos.primerasPorEntidad(entidadTipo, ids);
      const pares = await Promise.all(
        fotos.map(async (foto) => {
          try {
            const url = await this.photoService.urlParaRuta(foto.thumbRuta);
            return [foto.entidadId, url] as const;
          } catch {
            return [foto.entidadId, ''] as const;
          }
        }),
      );

      const mapa: Record<number, string> = {};
      for (const [id, url] of pares) {
        if (url) {
          mapa[id] = url;
        }
      }
      return mapa;
    } catch {
      return {};
    }
  }

  async cargarVarias(
    entidadTipo: EntidadFoto,
    ids: readonly number[],
    maximoPorEntidad = 2,
  ): Promise<Record<number, string[]>> {
    if (ids.length === 0) {
      return {};
    }

    try {
      const fotos = await this.fotos.listarPorEntidades(entidadTipo, ids);
      // Se recorta por entidad antes de leer archivos: sólo se cargan las que se muestran.
      const porEntidad = new Map<number, typeof fotos>();
      for (const foto of fotos) {
        const actuales = porEntidad.get(foto.entidadId) ?? [];
        if (actuales.length < maximoPorEntidad) {
          actuales.push(foto);
          porEntidad.set(foto.entidadId, actuales);
        }
      }
      const pares = await Promise.all(
        [...porEntidad.values()].flat().map(async (foto) => {
          try {
            const url = await this.photoService.urlParaRuta(foto.thumbRuta);
            return { id: foto.entidadId, url };
          } catch {
            return { id: foto.entidadId, url: '' };
          }
        }),
      );

      const mapa: Record<number, string[]> = {};
      for (const par of pares) {
        if (!par.url) {
          continue;
        }
        (mapa[par.id] ??= []).push(par.url);
      }
      return mapa;
    } catch {
      return {};
    }
  }
}
