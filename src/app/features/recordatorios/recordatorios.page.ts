import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, checkmarkDoneOutline, notificationsOutline, trashOutline } from 'ionicons/icons';

import { RecordatorioRepository } from '../../core/db/repositories/recordatorio.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { Recordatorio } from '../../shared/models/entidades';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-recordatorios',
  templateUrl: 'recordatorios.page.html',
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonNote,
    IonButton,
    IonSpinner,
    IonFab,
    IonFabButton,
    IonIcon,
    RouterLink,
    FechaPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordatoriosPage {
  private readonly repo = inject(RecordatorioRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly textos = TEXTOS;
  readonly recordatorios = signal<Recordatorio[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);

  constructor() {
    addIcons({ addOutline, checkmarkDoneOutline, notificationsOutline, trashOutline });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver se refresca en segundo plano.
    this.cargando.set(this.recordatorios().length === 0);
    this.error.set(null);
    try {
      this.recordatorios.set(await this.repo.listar());
    } catch {
      this.error.set(this.textos.recordatorios.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  abrir(recordatorio: Recordatorio): void {
    void this.router.navigate(['/tabs/mas/recordatorios', recordatorio.id, 'editar']);
  }

  async completar(recordatorio: Recordatorio): Promise<void> {
    await this.repo.completar(recordatorio.id);
    await this.feedback.exito(this.textos.recordatorios.completado);
    await this.cargar();
  }

  async eliminar(recordatorio: Recordatorio): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.recordatorios.eliminarTitulo,
      this.textos.recordatorios.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.eliminar(recordatorio.id);
    await this.feedback.deshacer(this.textos.recordatorios.eliminado, () =>
      this.repo.restaurar(recordatorio.id),
    );
    await this.cargar();
  }
}
