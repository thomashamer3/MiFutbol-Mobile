import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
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
import { checkmarkCircleOutline, ellipseOutline, trophyOutline } from 'ionicons/icons';

import { CamisetaRepository } from '../../core/db/repositories/camiseta.repository';
import { CanchaRepository } from '../../core/db/repositories/cancha.repository';
import { StatsRepository } from '../../core/db/repositories/stats.repository';
import { TEXTOS } from '../../core/i18n/textos';

interface Logro {
  titulo: string;
  detalle: string;
  desbloqueado: boolean;
}

@Component({
  selector: 'app-logros',
  templateUrl: 'logros.page.html',
  styleUrls: ['logros.page.scss'],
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
    IonIcon,
    IonNote,
    IonSpinner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogrosPage {
  private readonly stats = inject(StatsRepository);
  private readonly camisetas = inject(CamisetaRepository);
  private readonly canchas = inject(CanchaRepository);

  readonly textos = TEXTOS;
  readonly logros = signal<Logro[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);

  constructor() {
    addIcons({ trophyOutline, checkmarkCircleOutline, ellipseOutline });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver se refresca en segundo plano.
    this.cargando.set(this.logros().length === 0);
    this.error.set(null);
    try {
      const [resumen, camisetas, canchas] = await Promise.all([
        this.stats.resumen(),
        this.camisetas.listar({ incluirInactivas: true }),
        this.canchas.listar({ incluirInactivas: true }),
      ]);

      this.logros.set([
        {
          titulo: this.textos.logros.primero,
          detalle: this.textos.logros.primeroDetalle,
          desbloqueado: resumen.partidos >= 1,
        },
        {
          titulo: this.textos.logros.goles10,
          detalle: `${resumen.goles} / 10`,
          desbloqueado: resumen.goles >= 10,
        },
        {
          titulo: this.textos.logros.goles50,
          detalle: `${resumen.goles} / 50`,
          desbloqueado: resumen.goles >= 50,
        },
        {
          titulo: this.textos.logros.goles100,
          detalle: `${resumen.goles} / 100`,
          desbloqueado: resumen.goles >= 100,
        },
        {
          titulo: this.textos.logros.victorias10,
          detalle: `${resumen.victorias} / 10`,
          desbloqueado: resumen.victorias >= 10,
        },
        {
          titulo: this.textos.logros.racha3,
          detalle: `${resumen.mejorRacha} / 3`,
          desbloqueado: resumen.mejorRacha >= 3,
        },
        {
          titulo: this.textos.logros.racha5,
          detalle: `${resumen.mejorRacha} / 5`,
          desbloqueado: resumen.mejorRacha >= 5,
        },
        {
          titulo: this.textos.logros.camisetas5,
          detalle: `${camisetas.length} / 5`,
          desbloqueado: camisetas.length >= 5,
        },
        {
          titulo: this.textos.logros.canchas5,
          detalle: `${canchas.length} / 5`,
          desbloqueado: canchas.length >= 5,
        },
      ]);
    } catch {
      this.error.set(this.textos.comun.error);
    } finally {
      this.cargando.set(false);
    }
  }
}
