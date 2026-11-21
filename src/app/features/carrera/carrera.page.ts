import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { PartidoRepository } from '../../core/db/repositories/partido.repository';
import { PerfilRepository } from '../../core/db/repositories/perfil.repository';
import { ResumenEstadisticas, StatsRepository } from '../../core/db/repositories/stats.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { PartidoConRelaciones, Perfil } from '../../shared/models/entidades';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { ResultadoPartidoPipe } from '../../shared/pipes/resultado-partido.pipe';

@Component({
  selector: 'app-carrera',
  templateUrl: 'carrera.page.html',
  styleUrls: ['carrera.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonButton,
    IonList,
    IonItem,
    IonLabel,
    IonNote,
    IonSpinner,
    FechaPartidoPipe,
    ResultadoPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarreraPage {
  private readonly perfiles = inject(PerfilRepository);
  private readonly partidos = inject(PartidoRepository);
  private readonly stats = inject(StatsRepository);

  readonly textos = TEXTOS;
  readonly perfil = signal<Perfil | null>(null);
  readonly timeline = signal<PartidoConRelaciones[]>([]);
  readonly resumen = signal<ResumenEstadisticas | null>(null);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver se refresca en segundo plano.
    this.cargando.set(this.resumen() === null);
    this.error.set(null);
    try {
      const [perfil, timeline, resumen] = await Promise.all([
        this.perfiles.obtener(),
        this.partidos.listar({ limite: 10 }),
        this.stats.resumen(),
      ]);
      this.perfil.set(perfil);
      this.timeline.set(timeline);
      this.resumen.set(resumen);
    } catch {
      this.error.set(this.textos.comun.error);
    } finally {
      this.cargando.set(false);
    }
  }
}
