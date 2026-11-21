import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';

import { EquipoRepository } from '../../core/db/repositories/equipo.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { Equipo } from '../../shared/models/entidades';
import { FeedbackService } from '../../shared/ui/feedback.service';
import { PhotoPickerComponent } from '../../shared/ui/photo-picker.component';

@Component({
  selector: 'app-equipo-detalle',
  templateUrl: 'equipo-detalle.page.html',
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButtons,
    IonBackButton,
    IonButton,
    IonBadge,
    IonNote,
    IonSpinner,
    IonToggle,
    RouterLink,
    PhotoPickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EquipoDetallePage {
  private readonly repo = inject(EquipoRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  readonly textos = TEXTOS;
  readonly equipo = signal<Equipo | null>(null);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly idNumerico = computed(() => Number(this.id()));

  // ionViewWillEnter y no ngOnInit: al volver del formulario Ionic reutiliza esta vista.
  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo si no hay nada para mostrar; si no, se refresca en silencio.
    this.cargando.set(this.equipo() === null);
    this.error.set(null);
    try {
      const equipo = await this.repo.obtener(this.idNumerico());
      this.equipo.set(equipo);
      if (!equipo) {
        this.error.set(this.textos.equipos.noEncontrado);
      }
    } catch {
      this.error.set(this.textos.equipos.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  async cambiarActivo(activa: boolean): Promise<void> {
    const equipo = this.equipo();
    if (!equipo) {
      return;
    }
    await this.repo.cambiarActivo(equipo.id, activa);
    await this.cargar();
  }

  async eliminar(): Promise<void> {
    const equipo = this.equipo();
    if (!equipo) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.equipos.eliminarTitulo,
      this.textos.equipos.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.eliminar(equipo.id);
    await this.feedback.deshacer(this.textos.equipos.eliminado, () => this.repo.restaurar(equipo.id));
    await this.router.navigateByUrl('/tabs/mas/equipos', { replaceUrl: true });
  }
}
