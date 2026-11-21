import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonImg,
  IonModal,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cameraOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeCircleOutline,
  closeOutline,
  expandOutline,
} from 'ionicons/icons';

import { PhotoService } from '../../core/platform/photo.service';
import { TEXTOS } from '../../core/i18n/textos';
import { EntidadFoto, Foto } from '../../shared/models/entidades';
import { FeedbackService } from './feedback.service';

interface FotoConUrl {
  foto: Foto;
  url: string;
}

@Component({
  selector: 'app-photo-picker',
  templateUrl: 'photo-picker.component.html',
  styleUrls: ['photo-picker.component.scss'],
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonImg,
    IonModal,
    IonNote,
    IonSpinner,
    IonTitle,
    IonToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoPickerComponent {
  private readonly photoService = inject(PhotoService);
  private readonly feedback = inject(FeedbackService);

  readonly entidadTipo = input.required<EntidadFoto>();
  readonly entidadId = input.required<number>();
  readonly maximo = input(3);

  readonly textos = TEXTOS;
  readonly fotos = signal<FotoConUrl[]>([]);
  readonly cargando = signal(false);
  readonly procesando = signal(false);
  readonly error = signal<string | null>(null);
  readonly visorAbierto = signal(false);
  readonly indiceVisor = signal(0);
  readonly urlGrande = signal('');
  readonly cargandoGrande = signal(false);

  constructor() {
    addIcons({
      cameraOutline,
      chevronBackOutline,
      chevronForwardOutline,
      closeCircleOutline,
      closeOutline,
      expandOutline,
    });
    effect(() => {
      const id = this.entidadId();
      const tipo = this.entidadTipo();
      if (id > 0) {
        void this.cargar(tipo, id);
      }
    });
  }

  async agregar(): Promise<void> {
    if (this.fotos().length >= this.maximo() || this.procesando()) {
      if (this.fotos().length >= this.maximo()) {
        await this.feedback.error(this.textos.fotos.maximo);
      }
      return;
    }

    this.procesando.set(true);
    this.error.set(null);
    try {
      await this.photoService.agregar(this.entidadTipo(), this.entidadId());
      await this.cargar(this.entidadTipo(), this.entidadId());
    } catch {
      this.error.set(this.textos.fotos.error);
      await this.feedback.error(this.textos.fotos.error);
    } finally {
      this.procesando.set(false);
    }
  }

  async eliminar(foto: Foto): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.fotos.eliminarTitulo,
      this.textos.fotos.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.photoService.eliminar(foto);
    await this.cargar(this.entidadTipo(), this.entidadId());
  }

  async abrirVisor(item: FotoConUrl): Promise<void> {
    const indice = this.fotos().findIndex((foto) => foto.foto.id === item.foto.id);
    this.indiceVisor.set(indice >= 0 ? indice : 0);
    this.visorAbierto.set(true);
    await this.cargarGrande();
  }

  cerrarVisor(): void {
    this.visorAbierto.set(false);
    this.urlGrande.set('');
  }

  async fotoAnterior(): Promise<void> {
    const total = this.fotos().length;
    if (total <= 1) {
      return;
    }
    this.indiceVisor.update((indice) => (indice - 1 + total) % total);
    await this.cargarGrande();
  }

  async fotoSiguiente(): Promise<void> {
    const total = this.fotos().length;
    if (total <= 1) {
      return;
    }
    this.indiceVisor.update((indice) => (indice + 1) % total);
    await this.cargarGrande();
  }

  private async cargarGrande(): Promise<void> {
    const item = this.fotos()[this.indiceVisor()];
    if (!item) {
      this.urlGrande.set('');
      return;
    }

    this.cargandoGrande.set(true);
    try {
      this.urlGrande.set(await this.photoService.urlOriginal(item.foto));
    } catch {
      this.urlGrande.set(item.url);
    } finally {
      this.cargandoGrande.set(false);
    }
  }

  private async cargar(entidadTipo: EntidadFoto, entidadId: number): Promise<void> {
    this.cargando.set(true);
    try {
      const fotos = await this.photoService.listar(entidadTipo, entidadId);
      const conUrl = await Promise.all(
        fotos.map(async (foto) => ({ foto, url: await this.photoService.urlVisible(foto) })),
      );
      this.fotos.set(conUrl);
    } catch {
      this.error.set(this.textos.fotos.error);
    } finally {
      this.cargando.set(false);
    }
  }
}
