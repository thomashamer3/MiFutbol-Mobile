import { Injectable, inject } from '@angular/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

import { haceDiasIso } from '../utils/fechas';
import { DatabaseService } from '../db/database.service';
import { Fila, texto } from '../db/mappers';
import { BotinRepository } from '../db/repositories/botin.repository';
import { CamisetaRepository } from '../db/repositories/camiseta.repository';
import { CanchaRepository } from '../db/repositories/cancha.repository';
import { FinanciamientoRepository } from '../db/repositories/financiamiento.repository';
import { EquipoRepository } from '../db/repositories/equipo.repository';
import { LesionRepository } from '../db/repositories/lesion.repository';
import { PartidoRepository } from '../db/repositories/partido.repository';
import { RecordatorioRepository } from '../db/repositories/recordatorio.repository';

const RETENCION_DIAS = 30;
const CLAVE_OPTIMIZACION = 'ultima_optimizacion';
const DIAS_OPTIMIZACION = 30;
const MS_DIA = 86_400_000;
/** Fotos cuya entidad ya no existe (purgada de la papelera o huérfana). */
const FOTO_HUERFANA = `(entidad_tipo = 'partido' AND NOT EXISTS (SELECT 1 FROM partido WHERE id = foto.entidad_id))
   OR (entidad_tipo = 'camiseta' AND NOT EXISTS (SELECT 1 FROM camiseta WHERE id = foto.entidad_id))
   OR (entidad_tipo = 'cancha' AND NOT EXISTS (SELECT 1 FROM cancha WHERE id = foto.entidad_id))
   OR (entidad_tipo = 'equipo' AND NOT EXISTS (SELECT 1 FROM equipo WHERE id = foto.entidad_id))
   OR (entidad_tipo = 'botin' AND NOT EXISTS (SELECT 1 FROM botin WHERE id = foto.entidad_id))
   OR (entidad_tipo = 'lesion' AND NOT EXISTS (SELECT 1 FROM lesion WHERE id = foto.entidad_id))`;

@Injectable({ providedIn: 'root' })
export class MaintenanceService {
  private readonly db = inject(DatabaseService);
  private readonly partidos = inject(PartidoRepository);
  private readonly camisetas = inject(CamisetaRepository);
  private readonly canchas = inject(CanchaRepository);
  private readonly equipos = inject(EquipoRepository);
  private readonly botines = inject(BotinRepository);
  private readonly lesiones = inject(LesionRepository);
  private readonly recordatorios = inject(RecordatorioRepository);
  private readonly financiamientos = inject(FinanciamientoRepository);

  async purgarPapelera(): Promise<void> {
    const corte = haceDiasIso(RETENCION_DIAS);

    // Una sola transacción (un solo commit/persistencia). Cada paso sigue
    // siendo best-effort: si uno falla se registra y se sigue con el resto.
    await this.intentar(async () => {
      const fotosBorradas = await this.db.transaccionAislada(async (con) => {
        const yo = con(this);
        await yo.intentar(() => yo.partidos.purgarEliminados(RETENCION_DIAS));
        await yo.intentar(() => yo.camisetas.purgarEliminadas(RETENCION_DIAS));
        await yo.intentar(() => yo.canchas.purgarEliminadas(RETENCION_DIAS));
        await yo.intentar(() => yo.equipos.purgarEliminados(RETENCION_DIAS));
        await yo.intentar(() => yo.botines.purgarEliminados(RETENCION_DIAS));
        await yo.intentar(() => yo.lesiones.purgarEliminadas(RETENCION_DIAS));
        await yo.intentar(() => yo.recordatorios.purgarEliminados(RETENCION_DIAS));
        await yo.intentar(() => yo.financiamientos.purgarEliminados(RETENCION_DIAS));

        let borradas: Fila[] = [];
        await yo.intentar(async () => {
          const filas = await yo.db.consultar<Fila>(
            `SELECT ruta, thumb_ruta FROM foto WHERE ${FOTO_HUERFANA};`,
          );
          await yo.db.ejecutar(`DELETE FROM foto WHERE ${FOTO_HUERFANA};`);
          // Sólo después del DELETE: si falla, los archivos siguen en uso.
          borradas = filas;
        });

        await yo.intentar(() =>
          yo.db.ejecutar(
            `DELETE FROM sync_dirty
             WHERE partido_id IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM partido WHERE id = sync_dirty.partido_id)
               AND estado <> 'pendiente';`,
          ),
        );

        await yo.intentar(() =>
          yo.db.ejecutar(
            `DELETE FROM stats_cache WHERE actualizado_en < ?;`,
            [corte],
          ),
        );
        return borradas;
      });

      // Después del commit: con un rollback las filas vuelven y sus archivos
      // tienen que seguir existiendo.
      for (const foto of fotosBorradas) {
        for (const ruta of [texto(foto, 'ruta'), texto(foto, 'thumb_ruta')]) {
          if (ruta) {
            await Filesystem.deleteFile({ path: ruta, directory: Directory.Data }).catch(
              () => undefined,
            );
          }
        }
      }
    });
  }

  async optimizarBaseDatos(): Promise<void> {
    const filas = await this.db
      .consultar<Fila>('SELECT valor FROM settings WHERE clave = ? LIMIT 1;', [CLAVE_OPTIMIZACION])
      .catch(() => []);
    const ultima = filas[0] ? texto(filas[0], 'valor') : '';
    const fecha = Date.parse(ultima);
    const reciente = Number.isFinite(fecha) && Date.now() - fecha < DIAS_OPTIMIZACION * MS_DIA;

    // En Android "PRAGMA optimize/journal_mode" devuelven filas y el plugin
    // rechaza execute(); db.pragma() usa query() y no rompe el arranque.
    await this.intentar(() => this.db.pragma('PRAGMA optimize;'));

    if (reciente) {
      return;
    }

    await this.intentar(() => this.db.pragma('PRAGMA incremental_vacuum;'));
    await this.intentar(() =>
      this.db.ejecutar(
        `INSERT INTO settings (clave, valor) VALUES (?, ?)
         ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor;`,
        [CLAVE_OPTIMIZACION, new Date().toISOString()],
      ),
    );
  }

  private async intentar(trabajo: () => Promise<unknown>): Promise<void> {
    try {
      await trabajo();
    } catch (error) {
      // La limpieza es best-effort: no debe romper el arranque, pero tampoco
      // ocultar la causa (antes se descartaba en silencio).
      console.error('[MaintenanceService] Tarea de mantenimiento omitida.', error);
    }
  }
}

