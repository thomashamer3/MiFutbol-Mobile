import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonProgressBar,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, walletOutline } from 'ionicons/icons';

import {
  FinanciamientoRepository,
  ResumenMesFinanzas,
} from '../../core/db/repositories/financiamiento.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { aCentavos, aPesos } from '../../core/utils/dinero';
import { Financiamiento } from '../../shared/models/entidades';
import { DineroPipe } from '../../shared/pipes/dinero.pipe';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-finanzas',
  templateUrl: 'finanzas.page.html',
  styleUrls: ['finanzas.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonNote,
    IonBadge,
    IonProgressBar,
    IonButton,
    IonSpinner,
    IonFab,
    IonFabButton,
    IonIcon,
    RouterLink,
    DineroPipe,
    FechaPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinanzasPage {
  private readonly repo = inject(FinanciamientoRepository);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);

  readonly textos = TEXTOS;
  readonly movimientos = signal<Financiamiento[]>([]);
  readonly resumen = signal<ResumenMesFinanzas | null>(null);
  readonly presupuestoPesos = signal(0);
  readonly guardandoPresupuesto = signal(false);
  readonly mes = signal(new Date().toISOString().slice(0, 7));
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);

  constructor() {
    addIcons({ addOutline, walletOutline });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver o cambiar de mes se refresca en segundo plano.
    this.cargando.set(this.resumen() === null);
    this.error.set(null);
    try {
      const [movimientos, resumen] = await Promise.all([
        this.repo.listar(this.mes()),
        this.repo.resumenMes(this.mes()),
      ]);
      this.movimientos.set(movimientos);
      this.resumen.set(resumen);
      this.presupuestoPesos.set(aPesos(resumen.presupuestoCentavos));
    } catch {
      this.error.set(this.textos.finanzas.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  cambiarPresupuesto(valor: string | number | null | undefined): void {
    const numero = typeof valor === 'string' ? Number.parseFloat(valor.replace(',', '.')) : valor;
    this.presupuestoPesos.set(Number.isFinite(numero ?? NaN) ? Number(numero) : 0);
  }

  async guardarPresupuesto(): Promise<void> {
    if (this.guardandoPresupuesto()) {
      return;
    }
    this.guardandoPresupuesto.set(true);
    try {
      await this.repo.guardarPresupuesto(this.mes(), aCentavos(this.presupuestoPesos()));
      await this.feedback.exito(this.textos.finanzas.presupuestoGuardado);
      await this.cargar();
    } catch {
      await this.feedback.error(this.textos.finanzas.errorGuardar);
    } finally {
      this.guardandoPresupuesto.set(false);
    }
  }

  cambiarMes(valor: string): void {
    this.mes.set(valor);
    void this.cargar();
  }

  abrir(movimiento: Financiamiento): void {
    void this.router.navigate(['/tabs/mas/finanzas', movimiento.id, 'editar']);
  }
}
