import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonChip,
  IonContent,
  IonHeader,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';

import { CanchaRepository } from '../../core/db/repositories/cancha.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { minutosAHora } from '../../core/utils/horarios';
import { Cancha } from '../../shared/models/entidades';
import { DineroPipe } from '../../shared/pipes/dinero.pipe';
import { FeedbackService } from '../../shared/ui/feedback.service';
import { PhotoPickerComponent } from '../../shared/ui/photo-picker.component';

@Component({
  selector: 'app-cancha-detalle',
  templateUrl: 'cancha-detalle.page.html',
  styleUrls: ['cancha-detalle.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButtons,
    IonBackButton,
    IonButton,
    IonBadge,
    IonChip,
    IonNote,
    IonSpinner,
    IonToggle,
    RouterLink,
    PhotoPickerComponent,
    DineroPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanchaDetallePage {
  private readonly repo = inject(CanchaRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  readonly textos = TEXTOS;
  readonly cancha = signal<Cancha | null>(null);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly idNumerico = computed(() => Number(this.id()));
  readonly horario = computed(() => {
    const cancha = this.cancha();
    if (!cancha) {
      return '';
    }
    const desde = minutosAHora(cancha.horarioAperturaMin);
    const hasta = minutosAHora(cancha.horarioCierreMin);
    return desde && hasta ? `${desde} a ${hasta}` : this.textos.comun.sinDatos;
  });

  // ionViewWillEnter y no ngOnInit: al volver del formulario Ionic reutiliza esta vista.
  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo si no hay nada para mostrar; si no, se refresca en silencio.
    this.cargando.set(this.cancha() === null);
    this.error.set(null);
    try {
      const cancha = await this.repo.obtener(this.idNumerico());
      this.cancha.set(cancha);
      if (!cancha) {
        this.error.set(this.textos.canchas.noEncontrada);
      }
    } catch {
      this.error.set(this.textos.canchas.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  abrirMapa(): void {
    const cancha = this.cancha();
    if (!cancha || cancha.latitud === null || cancha.longitud === null) {
      return;
    }
    const url = `https://www.google.com/maps/search/?api=1&query=${cancha.latitud},${cancha.longitud}`;
    window.open(url, '_blank', 'noopener');
  }

  async cambiarActiva(activa: boolean): Promise<void> {
    const cancha = this.cancha();
    if (!cancha) {
      return;
    }
    await this.repo.cambiarActiva(cancha.id, activa);
    await this.cargar();
  }

  async eliminar(): Promise<void> {
    const cancha = this.cancha();
    if (!cancha) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.canchas.eliminarTitulo,
      this.textos.canchas.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.eliminar(cancha.id);
    await this.feedback.deshacer(this.textos.canchas.eliminada, () => this.repo.restaurar(cancha.id));
    await this.router.navigateByUrl('/tabs/mas/canchas', { replaceUrl: true });
  }
}
