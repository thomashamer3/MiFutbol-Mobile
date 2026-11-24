import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ChartData, ChartOptions } from 'chart.js';
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { shirtOutline } from 'ionicons/icons';

import {
  CamisetaRepository,
  EstadisticasCamiseta,
} from '../../../core/db/repositories/camiseta.repository';
import { etiquetasMes } from '../../../core/utils/fechas';
import { TEXTOS } from '../../../core/i18n/textos';
import { Camiseta } from '../../../shared/models/entidades';
import { BarChartComponent } from '../../../shared/ui/bar-chart/bar-chart.component';
import { DineroPipe } from '../../../shared/pipes/dinero.pipe';
import { StatCardComponent } from '../../../shared/ui/stat-card/stat-card.component';
import { FeedbackService } from '../../../shared/ui/feedback.service';
import { PhotoPickerComponent } from '../../../shared/ui/photo-picker.component';

@Component({
  selector: 'app-camiseta-detalle',
  templateUrl: 'camiseta-detalle.page.html',
  styleUrls: ['camiseta-detalle.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButtons,
    IonBackButton,
    IonButton,
    IonBadge,
    IonIcon,
    IonNote,
    IonSpinner,
    IonToggle,
    RouterLink,
    PhotoPickerComponent,
    DineroPipe,
    StatCardComponent,
    BarChartComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CamisetaDetallePage {
  private readonly repo = inject(CamisetaRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  readonly textos = TEXTOS;
  readonly camiseta = signal<Camiseta | null>(null);
  readonly chartData = signal<ChartData<'bar'>>({ labels: [], datasets: [] });
  readonly chartOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { grid: { display: false }, ticks: { maxRotation: 0 } },
      y: { beginAtZero: true, ticks: { precision: 0 } },
    },
  };
  readonly estadisticas = signal<EstadisticasCamiseta>({
    partidos: 0,
    goles: 0,
    asistencias: 0,
    victorias: 0,
    empates: 0,
    derrotas: 0,
  });
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly idNumerico = computed(() => Number(this.id()));

  constructor() {
    addIcons({ shirtOutline });
  }

  // ionViewWillEnter y no ngOnInit: al volver del formulario Ionic reutiliza esta vista.
  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo si no hay nada para mostrar; si no, se refresca en silencio.
    this.cargando.set(this.camiseta() === null);
    this.error.set(null);
    try {
      const camiseta = await this.repo.obtener(this.idNumerico());
      if (!camiseta) {
        this.error.set(this.textos.camisetas.noEncontrada);
        return;
      }
      this.camiseta.set(camiseta);
      this.estadisticas.set(await this.repo.estadisticas(camiseta.id));
      const uso = await this.repo.usoPorMes(camiseta.id);
      this.chartData.set({
        labels: etiquetasMes(uso.map((item) => item.mes)),
        datasets: [
          {
            data: uso.map((item) => item.partidos),
            label: TEXTOS.camisetas.partidos,
            backgroundColor:
              getComputedStyle(document.documentElement).getPropertyValue('--mf-brand').trim() ||
              '#3880ff',
            borderRadius: 4,
            maxBarThickness: 28,
          },
        ],
      });
    } catch {
      this.error.set(this.textos.camisetas.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  async marcarPredeterminada(): Promise<void> {
    const camiseta = this.camiseta();
    if (!camiseta) {
      return;
    }
    await this.repo.establecerPredeterminada(camiseta.id);
    this.camiseta.set({ ...camiseta, predeterminada: true });
  }

  async quitarPredeterminada(): Promise<void> {
    await this.repo.quitarPredeterminada();
    this.camiseta.update((actual) => (actual ? { ...actual, predeterminada: false } : actual));
  }

  async cambiarActiva(activa: boolean): Promise<void> {
    const camiseta = this.camiseta();
    if (!camiseta) {
      return;
    }
    await this.repo.cambiarActiva(camiseta.id, activa);
    this.camiseta.set({ ...camiseta, activa });
  }

  async eliminar(): Promise<void> {
    const camiseta = this.camiseta();
    if (!camiseta) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.camisetas.eliminarTitulo,
      this.textos.camisetas.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.eliminar(camiseta.id);
    await this.feedback.deshacer(this.textos.camisetas.eliminada, () => this.repo.restaurar(camiseta.id));
    await this.router.navigateByUrl('/tabs/armario/camisetas', { replaceUrl: true });
  }
}
