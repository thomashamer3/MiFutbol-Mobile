import { NgTemplateOutlet } from '@angular/common';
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
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';

import { BotinRepository } from '../../core/db/repositories/botin.repository';
import { CamisetaRepository } from '../../core/db/repositories/camiseta.repository';
import { CanchaRepository } from '../../core/db/repositories/cancha.repository';
import { EquipoRepository } from '../../core/db/repositories/equipo.repository';
import { FinanciamientoRepository } from '../../core/db/repositories/financiamiento.repository';
import { LesionRepository } from '../../core/db/repositories/lesion.repository';
import { PartidoRepository } from '../../core/db/repositories/partido.repository';
import { RecordatorioRepository } from '../../core/db/repositories/recordatorio.repository';
import { TEXTOS } from '../../core/i18n/textos';
import {
  Botin,
  Camiseta,
  Cancha,
  Equipo,
  Financiamiento,
  Lesion,
  PartidoConRelaciones,
  Recordatorio,
} from '../../shared/models/entidades';
import { DineroPipe } from '../../shared/pipes/dinero.pipe';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { FeedbackService } from '../../shared/ui/feedback.service';

type Categoria =
  | 'partidos'
  | 'camisetas'
  | 'canchas'
  | 'equipos'
  | 'botines'
  | 'lesiones'
  | 'recordatorios'
  | 'financiamientos';

const CATEGORIAS: readonly Categoria[] = [
  'partidos',
  'camisetas',
  'canchas',
  'equipos',
  'botines',
  'lesiones',
  'recordatorios',
  'financiamientos',
];

@Component({
  selector: 'app-papelera',
  templateUrl: 'papelera.page.html',
  styleUrls: ['papelera.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButtons,
    IonBackButton,
    IonSegment,
    IonSegmentButton,
    IonList,
    IonItem,
    IonLabel,
    IonNote,
    IonButton,
    IonSpinner,
    IonIcon,
    NgTemplateOutlet,
    DineroPipe,
    FechaPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PapeleraPage {
  private readonly partidosRepo = inject(PartidoRepository);
  private readonly camisetasRepo = inject(CamisetaRepository);
  private readonly canchasRepo = inject(CanchaRepository);
  private readonly equiposRepo = inject(EquipoRepository);
  private readonly botinesRepo = inject(BotinRepository);
  private readonly lesionesRepo = inject(LesionRepository);
  private readonly recordatoriosRepo = inject(RecordatorioRepository);
  private readonly financiamientosRepo = inject(FinanciamientoRepository);
  private readonly feedback = inject(FeedbackService);

  readonly textos = TEXTOS;
  readonly categoria = signal<Categoria>('partidos');
  readonly partidos = signal<PartidoConRelaciones[]>([]);
  readonly camisetas = signal<Camiseta[]>([]);
  readonly canchas = signal<Cancha[]>([]);
  readonly equipos = signal<Equipo[]>([]);
  readonly botines = signal<Botin[]>([]);
  readonly lesiones = signal<Lesion[]>([]);
  readonly recordatorios = signal<Recordatorio[]>([]);
  readonly financiamientos = signal<Financiamiento[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  private cargado = false;

  constructor() {
    addIcons({ trashOutline });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  cambiarCategoria(valor: string | number | undefined): void {
    if (typeof valor === 'string' && (CATEGORIAS as readonly string[]).includes(valor)) {
      this.categoria.set(valor as Categoria);
    }
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver se refresca en segundo plano.
    this.cargando.set(!this.cargado);
    this.error.set(null);
    try {
      const [
        partidos,
        camisetas,
        canchas,
        equipos,
        botines,
        lesiones,
        recordatorios,
        financiamientos,
      ] = await Promise.all([
        this.partidosRepo.listarPapelera(),
        this.camisetasRepo.listarPapelera(),
        this.canchasRepo.listarPapelera(),
        this.equiposRepo.listarPapelera(),
        this.botinesRepo.listarPapelera(),
        this.lesionesRepo.listarPapelera(),
        this.recordatoriosRepo.listarPapelera(),
        this.financiamientosRepo.listarPapelera(),
      ]);
      this.partidos.set(partidos);
      this.camisetas.set(camisetas);
      this.canchas.set(canchas);
      this.equipos.set(equipos);
      this.botines.set(botines);
      this.lesiones.set(lesiones);
      this.recordatorios.set(recordatorios);
      this.financiamientos.set(financiamientos);
      this.cargado = true;
    } catch {
      this.error.set(this.textos.papelera.error);
    } finally {
      this.cargando.set(false);
    }
  }

  async restaurar(categoria: Categoria, id: number): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.papelera.restaurarTitulo,
      this.textos.papelera.restaurarMensaje,
      this.textos.comun.restaurar,
    );
    if (!confirmado) {
      return;
    }

    try {
      await this.ejecutar(categoria, id, 'restaurar');
      await this.feedback.exito(this.textos.papelera.restaurado);
      await this.cargar();
    } catch {
      await this.feedback.error(this.textos.papelera.error);
    }
  }

  async borrar(categoria: Categoria, id: number): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.papelera.borrarTitulo,
      this.textos.papelera.borrarMensaje,
      this.textos.comun.borrarDefinitivo,
    );
    if (!confirmado) {
      return;
    }

    try {
      await this.ejecutar(categoria, id, 'borrar');
      await this.feedback.exito(this.textos.papelera.borrado);
      await this.cargar();
    } catch {
      await this.feedback.error(this.textos.papelera.error);
    }
  }

  private async ejecutar(categoria: Categoria, id: number, accion: 'restaurar' | 'borrar'): Promise<void> {
    switch (categoria) {
      case 'partidos':
        await (accion === 'restaurar'
          ? this.partidosRepo.restaurar(id)
          : this.partidosRepo.borrarDefinitivo(id));
        return;
      case 'camisetas':
        await (accion === 'restaurar'
          ? this.camisetasRepo.restaurar(id)
          : this.camisetasRepo.borrarDefinitivo(id));
        return;
      case 'canchas':
        await (accion === 'restaurar'
          ? this.canchasRepo.restaurar(id)
          : this.canchasRepo.borrarDefinitivo(id));
        return;
      case 'equipos':
        await (accion === 'restaurar'
          ? this.equiposRepo.restaurar(id)
          : this.equiposRepo.borrarDefinitivo(id));
        return;
      case 'botines':
        await (accion === 'restaurar'
          ? this.botinesRepo.restaurar(id)
          : this.botinesRepo.borrarDefinitivo(id));
        return;
      case 'lesiones':
        await (accion === 'restaurar'
          ? this.lesionesRepo.restaurar(id)
          : this.lesionesRepo.borrarDefinitivo(id));
        return;
      case 'recordatorios':
        await (accion === 'restaurar'
          ? this.recordatoriosRepo.restaurar(id)
          : this.recordatoriosRepo.borrarDefinitivo(id));
        return;
      case 'financiamientos':
        await (accion === 'restaurar'
          ? this.financiamientosRepo.restaurar(id)
          : this.financiamientosRepo.borrarDefinitivo(id));
        return;
    }
  }
}

