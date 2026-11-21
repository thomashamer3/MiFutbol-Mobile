import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { ChartData, ChartOptions } from 'chart.js';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonRefresher,
  IonRefresherContent,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import type { RefresherCustomEvent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { statsChartOutline } from 'ionicons/icons';

import { DatabaseService } from '../../core/db/database.service';
import { StatsRepository } from '../../core/db/repositories/stats.repository';
import {
  EstadisticaEntidad,
  PuntoMes,
  RecordsEstadisticas,
  ResumenEstadisticas,
} from '../../core/db/repositories/stats.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { BarChartComponent } from '../../shared/ui/bar-chart/bar-chart.component';
import { etiquetasMes } from '../../core/utils/fechas';
import { NumeroPipe } from '../../shared/pipes/numero.pipe';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { StatCardComponent } from '../../shared/ui/stat-card/stat-card.component';

type Seccion = 'resumen' | 'camisetas' | 'canchas' | 'records';

/** Lee un token CSS del tema para Chart.js (que pinta en canvas y no entiende var()). */
function colorTema(token: string, respaldo: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || respaldo;
}

@Component({
  selector: 'app-estadisticas',
  templateUrl: 'estadisticas.page.html',
  styleUrls: ['estadisticas.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonRefresher,
    IonRefresherContent,
    IonSegment,
    IonSegmentButton,
    IonList,
    IonItem,
    IonLabel,
    IonNote,
    IonSpinner,
    BarChartComponent,
    StatCardComponent,
    FechaPartidoPipe,
    NumeroPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EstadisticasPage {
  private readonly stats = inject(StatsRepository);
  private readonly db = inject(DatabaseService);
  /** Valor de `db.escrituras()` en la última carga; -1 si nunca se cargó. */
  private escriturasCargadas = -1;

  readonly textos = TEXTOS;
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly seccion = signal<Seccion>('resumen');
  readonly resumen = signal<ResumenEstadisticas | null>(null);
  readonly camisetas = signal<EstadisticaEntidad[]>([]);
  readonly canchas = signal<EstadisticaEntidad[]>([]);
  readonly porMes = signal<PuntoMes[]>([]);
  readonly records = signal<RecordsEstadisticas | null>(null);
  readonly hayDatos = computed(() => (this.resumen()?.partidos ?? 0) > 0);

  readonly chartData = signal<ChartData<'bar'>>({ labels: [], datasets: [] });
  readonly chartOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom' } },
    scales: {
      x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 8 } },
      y: { beginAtZero: true, ticks: { precision: 0 } },
    },
  };

  constructor() {
    addIcons({ statsChartOutline });
  }

  ionViewWillEnter(): void {
    // Las estadísticas solo cambian si hubo escrituras desde la última carga.
    if (this.escriturasCargadas !== this.db.escrituras()) {
      void this.cargar();
    }
  }

  async refrescar(evento: RefresherCustomEvent): Promise<void> {
    await this.cargar();
    await evento.target.complete();
  }

  async cargar(): Promise<void> {
    this.cargando.set(this.resumen() === null);
    this.error.set(null);
    this.escriturasCargadas = this.db.escrituras();
    try {
      const [resumen, camisetas, canchas, porMes, records] = await Promise.all([
        this.stats.resumen(),
        this.stats.porCamiseta(),
        this.stats.porCancha(),
        this.stats.porMes(),
        this.stats.records(),
      ]);
      this.resumen.set(resumen);
      this.camisetas.set(camisetas);
      this.canchas.set(canchas);
      this.porMes.set(porMes);
      this.records.set(records);
      this.chartData.set({
        labels: etiquetasMes(porMes.map((punto) => punto.mes)),
        datasets: [
          {
            label: TEXTOS.estadisticas.goles,
            data: porMes.map((punto) => punto.goles),
            backgroundColor: colorTema('--mf-brand', '#2f6a1f'),
            borderRadius: 4,
            maxBarThickness: 18,
          },
          {
            label: TEXTOS.estadisticas.asistencias,
            data: porMes.map((punto) => punto.asistencias),
            backgroundColor: colorTema('--mf-accent', '#f2b134'),
            borderRadius: 4,
            maxBarThickness: 18,
          },
        ],
      });
    } catch {
      this.escriturasCargadas = -1;
      this.error.set(this.textos.estadisticas.error);
    } finally {
      this.cargando.set(false);
    }
  }

  cambiarSeccion(valor: string | number | undefined): void {
    if (
      valor === 'resumen' ||
      valor === 'camisetas' ||
      valor === 'canchas' ||
      valor === 'records'
    ) {
      this.seccion.set(valor);
    }
  }
}
