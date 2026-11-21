import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonNote,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import type { RefresherCustomEvent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  calendarOutline,
  documentTextOutline,
  footballOutline,
  handLeftOutline,
  medkitOutline,
  notificationsOutline,
  trendingUpOutline,
  trophyOutline,
} from 'ionicons/icons';

import { DatabaseService } from '../../core/db/database.service';
import { DiagnosticsService } from '../../core/diagnostics/diagnostics.service';
import { PartidoRepository } from '../../core/db/repositories/partido.repository';
import { PerfilRepository } from '../../core/db/repositories/perfil.repository';
import { TEXTOS } from '../../core/i18n/textos';
import {
  PartidoConRelaciones,
  ResumenInicio,
} from '../../shared/models/entidades';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { ResultadoPartidoPipe } from '../../shared/pipes/resultado-partido.pipe';

// Falta en TEXTOS (solo lectura en esta tarea): mover a TEXTOS.inicio.accesos.
const RESUMEN_VACIO: ResumenInicio = {
  partidos: 0,
  goles: 0,
  asistencias: 0,
  victorias: 0,
  porcentajeVictorias: 0,
  promedioGolesAsistencias: 0,
};

@Component({
  selector: 'app-inicio',
  templateUrl: 'inicio.page.html',
  styleUrls: ['inicio.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonCard,
    IonCardContent,
    IonButton,
    IonNote,
    IonRefresher,
    IonRefresherContent,
    IonSpinner,
    IonIcon,
    RouterLink,
    FechaPartidoPipe,
    ResultadoPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InicioPage {
  private readonly partidos = inject(PartidoRepository);
  private readonly perfiles = inject(PerfilRepository);
  private readonly diagnostics = inject(DiagnosticsService);
  private readonly db = inject(DatabaseService);
  /** Valor de `db.escrituras()` en la última carga; -1 si nunca se cargó. */
  private escriturasCargadas = -1;

  readonly textos = TEXTOS;
  readonly resumen = signal<ResumenInicio>(RESUMEN_VACIO);
  readonly ultimoPartido = signal<PartidoConRelaciones | null>(null);
  readonly nombre = signal('');
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);

  readonly metricas = computed(() => [
    {
      etiqueta: TEXTOS.inicio.metricas.partidos,
      valor: this.resumen().partidos,
      icono: 'calendar-outline',
      tono: 'brand',
    },
    {
      etiqueta: TEXTOS.inicio.metricas.goles,
      valor: this.resumen().goles,
      icono: 'football-outline',
      tono: 'accent',
    },
    {
      etiqueta: TEXTOS.inicio.metricas.asistencias,
      valor: this.resumen().asistencias,
      icono: 'hand-left-outline',
      tono: 'sky',
    },
    {
      etiqueta: TEXTOS.inicio.metricas.victorias,
      valor: this.resumen().victorias,
      icono: 'trophy-outline',
      tono: 'win',
    },
    {
      etiqueta: TEXTOS.inicio.metricas.promedio,
      valor: this.resumen().promedioGolesAsistencias,
      icono: 'trending-up-outline',
      tono: 'brand',
    },
  ]);

  readonly porcentaje = computed(() => `${this.resumen().porcentajeVictorias}%`);
  /** Clase CSS por resultado (0 sin definir, 1 victoria, 2 empate, 3 derrota). */
  readonly clasesResultado: Record<number, string> = {
    1: 'mf-pill mf-pill--win',
    2: 'mf-pill mf-pill--draw',
    3: 'mf-pill mf-pill--loss',
  };

  constructor() {
    addIcons({
      addOutline,
      calendarOutline,
      documentTextOutline,
      footballOutline,
      handLeftOutline,
      medkitOutline,
      notificationsOutline,
      trendingUpOutline,
      trophyOutline,
    });
  }

  ionViewWillEnter(): void {
    if (this.escriturasCargadas !== this.db.escrituras()) {
      void this.cargar();
    }
  }

  async refrescar(evento: RefresherCustomEvent): Promise<void> {
    await this.cargar();
    await evento.target.complete();
  }

  ionViewDidEnter(): void {
    this.diagnostics.marcar('first-paint');
  }

  async cargar(): Promise<void> {
    // El spinner solo aparece en la primera carga; después se refresca en silencio.
    this.cargando.set(this.escriturasCargadas === -1);
    this.error.set(null);
    this.escriturasCargadas = this.db.escrituras();
    try {
      const [resumen, ultimos, perfil] = await Promise.all([
        this.partidos.resumen(),
        this.partidos.listar({ limite: 1 }),
        this.perfiles.obtener(),
      ]);
      this.resumen.set(resumen);
      this.ultimoPartido.set(ultimos[0] ?? null);
      this.nombre.set(perfil?.nombre ?? '');
    } catch {
      this.escriturasCargadas = -1;
      this.error.set(this.textos.inicio.error);
    } finally {
      this.cargando.set(false);
    }
  }
}

