import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonNote,
  IonProgressBar,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendarOutline,
  copyOutline,
  footballOutline,
  locationOutline,
  star,
  starOutline,
  thermometerOutline,
  trashOutline,
  waterOutline,
  speedometerOutline,
} from 'ionicons/icons';

import { PartidoRepository } from '../../core/db/repositories/partido.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { fechaHoraLocal, textoDiaPartido } from '../../core/utils/fechas';
import { descripcionClima } from '../../core/weather/weather.service';
import { PartidoConRelaciones } from '../../shared/models/entidades';
import { DineroPipe } from '../../shared/pipes/dinero.pipe';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { ResultadoPartidoPipe } from '../../shared/pipes/resultado-partido.pipe';
import { FeedbackService } from '../../shared/ui/feedback.service';
import { PhotoPickerComponent } from '../../shared/ui/photo-picker.component';

const CLIMAS = ['Sin definir', 'Despejado', 'Nublado', 'Lluvia', 'Viento', 'Frío', 'Calor'];
const ESTADOS_CANCHA = [
  'Sin definir',
  'Excelente',
  'Buena',
  'Regular',
  'Mala',
  'Pésima',
];
const TARJETAS = ['No', 'No', 'Amarilla', 'Roja'];

@Component({
  selector: 'app-partido-detalle',
  templateUrl: 'partido-detalle.page.html',
  styleUrls: ['partido-detalle.page.scss'],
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
    IonProgressBar,
    IonSpinner,
    RouterLink,
    PhotoPickerComponent,
    DineroPipe,
    FechaPartidoPipe,
    ResultadoPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartidoDetallePage {
  private readonly repo = inject(PartidoRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  readonly textos = TEXTOS;
  readonly partido = signal<PartidoConRelaciones | null>(null);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly idNumerico = computed(() => Number(this.id()));

  readonly tipoTexto = computed(() => {
    const partido = this.partido();
    if (!partido) {
      return '';
    }
    if (partido.tipoPartido === 2) {
      return this.textos.partidos.torneoModalidad;
    }
    if (partido.tipoPartido === 3) {
      return this.textos.partidos.entrenamiento;
    }
    return this.textos.partidos.amistoso;
  });

  readonly climaTexto = computed(() => {
    const partido = this.partido();
    return partido ? (CLIMAS[partido.clima] ?? '') : '';
  });

  readonly diaTexto = computed(() => {
    const partido = this.partido();
    return partido ? textoDiaPartido(partido.dia) : '';
  });

  readonly condicionTexto = computed(() => {
    const partido = this.partido();
    return partido ? descripcionClima(partido.weatherCode) : '';
  });

  readonly estadoCanchaTexto = computed(() => {
    const partido = this.partido();
    return partido ? (ESTADOS_CANCHA[partido.estadoCancha] ?? '') : '';
  });

  readonly tarjetaTexto = computed(() => {
    const partido = this.partido();
    return partido ? (TARJETAS[partido.tarjeta] ?? TARJETAS[1]) : '';
  });

  readonly claseResultado = computed(() => {
    const partido = this.partido();
    if (!partido) {
      return 'empate';
    }
    if (partido.resultado === 1) {
      return 'victoria';
    }
    if (partido.resultado === 3) {
      return 'derrota';
    }
    return 'empate';
  });

  readonly tieneClima = computed(() => {
    const partido = this.partido();
    return Boolean(
      partido &&
        (partido.clima > 0 ||
          partido.temperaturaC !== null ||
          partido.precipMm !== null ||
          partido.windKmh !== null ||
          partido.weatherCode !== null),
    );
  });

  /** El clima elegido a mano no trae mediciones: sin ellas no se muestran "— °C". */
  readonly tieneMedicion = computed(() => {
    const partido = this.partido();
    return Boolean(
      partido &&
        (partido.temperaturaC !== null || partido.precipMm !== null || partido.windKmh !== null),
    );
  });

  readonly tieneRendimiento = computed(() => {
    const partido = this.partido();
    return Boolean(
      partido &&
        (partido.rendimientoGeneral > 0 ||
          partido.cansancio > 0 ||
          partido.estadoAnimo > 0),
    );
  });

  /** Tags únicos y recortados, sin vacíos. */
  readonly tags = computed(() => [
    ...new Set(
      (this.partido()?.tags ?? '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ]);

  readonly temperaturaTexto = computed(() => this.formatear(this.partido()?.temperaturaC));
  readonly sensacionTexto = computed(() => this.formatear(this.partido()?.apparentTempC));
  readonly lluviaTexto = computed(() => this.formatear(this.partido()?.precipMm));
  readonly vientoTexto = computed(() => this.formatear(this.partido()?.windKmh));

  constructor() {
    addIcons({
      calendarOutline,
      copyOutline,
      footballOutline,
      locationOutline,
      star,
      starOutline,
      thermometerOutline,
      trashOutline,
      waterOutline,
      speedometerOutline,
    });
  }

  // ionViewWillEnter y no ngOnInit: al volver del formulario Ionic reutiliza esta vista.
  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo si no hay nada para mostrar; si no, se refresca en silencio.
    this.cargando.set(this.partido() === null);
    this.error.set(null);
    try {
      const partido = await this.repo.obtenerConRelaciones(this.idNumerico());
      this.partido.set(partido);
      if (!partido) {
        this.error.set(this.textos.partidos.noEncontrado);
      }
    } catch {
      this.error.set(this.textos.partidos.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  async cambiarFavorito(): Promise<void> {
    const partido = this.partido();
    if (!partido) {
      return;
    }
    try {
      await this.repo.cambiarFavorito(partido.id, !partido.favorito);
      this.partido.set({ ...partido, favorito: !partido.favorito });
    } catch {
      await this.feedback.error(this.textos.comun.error);
    }
  }

  async duplicar(): Promise<void> {
    const partido = this.partido();
    if (!partido) {
      return;
    }
    try {
      const nuevo = await this.repo.duplicar(partido.id, fechaHoraLocal(new Date().toISOString()));
      await this.feedback.exito(this.textos.partidos.duplicado);
      await this.router.navigate(['/tabs/partidos', nuevo.id, 'editar']);
    } catch {
      await this.feedback.error(this.textos.comun.error);
    }
  }

  async eliminar(): Promise<void> {
    const partido = this.partido();
    if (!partido) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.partidos.eliminarTitulo,
      this.textos.partidos.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    try {
      await this.repo.eliminar(partido.id);
      await this.feedback.deshacer(this.textos.partidos.eliminado, () => this.repo.restaurar(partido.id));
      await this.router.navigateByUrl('/tabs/partidos', { replaceUrl: true });
    } catch {
      await this.feedback.error(this.textos.comun.error);
    }
  }

  private formatear(valor: number | null | undefined): string {
    if (valor === null || valor === undefined) {
      return '—';
    }
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(valor);
  }
}
