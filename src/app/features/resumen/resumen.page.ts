import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { PerfilRepository } from '../../core/db/repositories/perfil.repository';
import { ResumenEstadisticas, StatsRepository } from '../../core/db/repositories/stats.repository';
import { SummaryService } from '../../core/platform/summary.service';
import { TEXTOS } from '../../core/i18n/textos';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-resumen',
  templateUrl: 'resumen.page.html',
  styleUrls: ['resumen.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonButton,
    IonNote,
    IonSpinner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResumenPage {
  private readonly stats = inject(StatsRepository);
  private readonly perfiles = inject(PerfilRepository);
  private readonly summary = inject(SummaryService);
  private readonly feedback = inject(FeedbackService);

  readonly textos = TEXTOS;
  readonly imagen = signal<string | null>(null);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly generando = signal(false);

  ionViewWillEnter(): void {
    void this.generar();
  }

  async generar(): Promise<void> {
    // Spinner solo si todavía no hay imagen; al regenerar se mantiene la anterior.
    this.cargando.set(this.imagen() === null);
    this.generando.set(true);
    this.error.set(null);
    try {
      const [resumen, perfil] = await Promise.all([
        this.stats.resumen(),
        this.perfiles.obtener(),
      ]);
      this.imagen.set(this.summary.generar(resumen, perfil?.nombre ?? ''));
    } catch {
      this.error.set(this.textos.resumen.error);
    } finally {
      this.cargando.set(false);
      this.generando.set(false);
    }
  }

  async compartir(): Promise<void> {
    const imagen = this.imagen();
    if (!imagen) {
      return;
    }
    try {
      await this.summary.compartir(imagen);
      await this.feedback.exito(this.textos.resumen.compartido);
    } catch {
      await this.feedback.error(this.textos.resumen.error);
    }
  }
}
