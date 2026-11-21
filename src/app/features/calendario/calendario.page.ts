import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonDatetime,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { LesionRepository } from '../../core/db/repositories/lesion.repository';
import { PartidoRepository } from '../../core/db/repositories/partido.repository';
import { RecordatorioRepository } from '../../core/db/repositories/recordatorio.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { Lesion, PartidoConRelaciones, Recordatorio } from '../../shared/models/entidades';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';

@Component({
  selector: 'app-calendario',
  templateUrl: 'calendario.page.html',
  styleUrls: ['calendario.page.scss'],
  imports: [
    IonBackButton,
    IonButtons,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonDatetime,
    IonList,
    IonItem,
    IonLabel,
    IonNote,
    IonButton,
    IonSpinner,
    FechaPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarioPage {
  private readonly partidos = inject(PartidoRepository);
  private readonly lesiones = inject(LesionRepository);
  private readonly recordatorios = inject(RecordatorioRepository);

  readonly textos = TEXTOS;
  readonly fecha = signal(new Date().toISOString().slice(0, 10));
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly partidosDia = signal<PartidoConRelaciones[]>([]);
  // Lesiones y recordatorios se traen una vez por entrada y se filtran en memoria por fecha.
  private readonly todasLesiones = signal<Lesion[]>([]);
  private readonly todosRecordatorios = signal<Recordatorio[]>([]);
  readonly lesionesDia = computed(() =>
    this.todasLesiones().filter((item) => item.fecha.slice(0, 10) === this.fecha()),
  );
  readonly recordatoriosDia = computed(() =>
    this.todosRecordatorios().filter((item) => item.fechaHora.slice(0, 10) === this.fecha()),
  );

  ionViewWillEnter(): void {
    void this.cargar();
  }

  cambiarFecha(valor: string | string[] | null | undefined): void {
    if (typeof valor === 'string') {
      this.fecha.set(valor.slice(0, 10));
      void this.cargarPartidos();
    }
  }

  async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      const [lesiones, recordatorios] = await Promise.all([
        this.lesiones.listar(),
        this.recordatorios.listar(true),
        this.cargarPartidos(),
      ]);
      this.todasLesiones.set(lesiones);
      this.todosRecordatorios.set(recordatorios);
    } catch {
      this.error.set(this.textos.comun.error);
    } finally {
      this.cargando.set(false);
    }
  }

  private async cargarPartidos(): Promise<void> {
    try {
      this.partidosDia.set(await this.partidos.listarPorDia(this.fecha()));
    } catch {
      this.error.set(this.textos.comun.error);
    }
  }
}
