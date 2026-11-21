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
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, bandageOutline } from 'ionicons/icons';

import { LesionRepository } from '../../core/db/repositories/lesion.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { Lesion } from '../../shared/models/entidades';
import { TitleCasePipe } from '@angular/common';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';

@Component({
  selector: 'app-lesiones',
  templateUrl: 'lesiones.page.html',
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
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
    RouterLink,
    FechaPartidoPipe,
    TitleCasePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LesionesPage {
  private readonly repo = inject(LesionRepository);
  private readonly router = inject(Router);

  readonly textos = TEXTOS;
  readonly lesiones = signal<Lesion[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);

  constructor() {
    addIcons({ addOutline, bandageOutline });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver se refresca en segundo plano.
    this.cargando.set(this.lesiones().length === 0);
    this.error.set(null);
    try {
      this.lesiones.set(await this.repo.listar());
    } catch {
      this.error.set(this.textos.lesiones.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  abrir(lesion: Lesion): void {
    void this.router.navigate(['/tabs/mas/lesiones', lesion.id, 'editar']);
  }
}
