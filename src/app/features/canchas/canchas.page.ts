import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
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
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSearchbar,
  IonThumbnail,
  IonImg,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, locationOutline } from 'ionicons/icons';

import { CanchaRepository } from '../../core/db/repositories/cancha.repository';
import { ThumbnailService } from '../../core/platform/thumbnail.service';
import { TEXTOS } from '../../core/i18n/textos';
import { Cancha } from '../../shared/models/entidades';

@Component({
  selector: 'app-canchas',
  templateUrl: 'canchas.page.html',
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonSearchbar,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonNote,
    IonButton,
    IonSpinner,
    IonFab,
    IonFabButton,
    IonIcon,
    IonThumbnail,
    IonImg,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanchasPage {
  private readonly repo = inject(CanchaRepository);
  private readonly thumbnails = inject(ThumbnailService);

  readonly textos = TEXTOS;
  readonly canchas = signal<Cancha[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly incluirInactivas = signal(false);
  readonly busqueda = signal('');
  readonly thumbs = signal<Record<number, string>>({});

  constructor() {
    addIcons({ addOutline, locationOutline });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver o buscar se refresca en segundo plano.
    this.cargando.set(this.canchas().length === 0 && !this.busqueda());
    this.error.set(null);
    try {
      const lista = await this.repo.listar({
        incluirInactivas: this.incluirInactivas(),
        busqueda: this.busqueda(),
      });
      this.canchas.set(lista);
      // Los thumbnails no bloquean el primer render de la lista.
      void this.thumbnails
        .cargar('cancha', lista.map((c) => c.id))
        .then((mapa) => this.thumbs.set(mapa))
        .catch(() => undefined);
    } catch {
      this.error.set(this.textos.canchas.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  buscar(valor: string): void {
    this.busqueda.set(valor);
    void this.cargar();
  }

  alternarInactivas(): void {
    this.incluirInactivas.update((valor) => !valor);
    void this.cargar();
  }
}
