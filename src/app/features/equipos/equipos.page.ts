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
import { addOutline, peopleOutline } from 'ionicons/icons';

import { EquipoRepository } from '../../core/db/repositories/equipo.repository';
import { ThumbnailService } from '../../core/platform/thumbnail.service';
import { TEXTOS } from '../../core/i18n/textos';
import { Equipo } from '../../shared/models/entidades';

@Component({
  selector: 'app-equipos',
  templateUrl: 'equipos.page.html',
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
export class EquiposPage {
  private readonly repo = inject(EquipoRepository);
  private readonly thumbnails = inject(ThumbnailService);

  readonly textos = TEXTOS;
  readonly equipos = signal<Equipo[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly incluirInactivos = signal(false);
  readonly busqueda = signal('');
  readonly thumbs = signal<Record<number, string>>({});

  constructor() {
    addIcons({ addOutline, peopleOutline });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver o buscar se refresca en segundo plano.
    this.cargando.set(this.equipos().length === 0 && !this.busqueda());
    this.error.set(null);
    try {
      const lista = await this.repo.listar({
        incluirInactivos: this.incluirInactivos(),
        busqueda: this.busqueda(),
      });
      this.equipos.set(lista);
      // Los thumbnails no bloquean el primer render de la lista.
      void this.thumbnails
        .cargar('equipo', lista.map((e) => e.id))
        .then((mapa) => this.thumbs.set(mapa))
        .catch(() => undefined);
    } catch {
      this.error.set(this.textos.equipos.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  buscar(valor: string): void {
    this.busqueda.set(valor);
    void this.cargar();
  }

  alternarInactivos(): void {
    this.incluirInactivos.update((valor) => !valor);
    void this.cargar();
  }

}
