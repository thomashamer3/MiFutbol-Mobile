import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonImg,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSearchbar,
  IonSpinner,
  IonThumbnail,
  IonSegment,
  IonSegmentButton,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  eyeOffOutline,
  eyeOutline,
  footballOutline,
  footstepsOutline,
  refreshOutline,
  shuffleOutline,
} from 'ionicons/icons';

import { BotinRepository } from '../../../core/db/repositories/botin.repository';
import { ThumbnailService } from '../../../core/platform/thumbnail.service';
import { TEXTOS } from '../../../core/i18n/textos';
import { Botin } from '../../../shared/models/entidades';
import { FeedbackService } from '../../../shared/ui/feedback.service';

@Component({
  selector: 'app-botines',
  templateUrl: 'botines.page.html',
  styleUrls: ['botines.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonContent,
    IonSearchbar,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonNote,
    IonButton,
    IonButtons,
    IonSegment,
    IonSegmentButton,
    IonSpinner,
    IonThumbnail,
    IonImg,
    IonFab,
    IonFabButton,
    IonIcon,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BotinesPage {
  private readonly repo = inject(BotinRepository);
  private readonly thumbnails = inject(ThumbnailService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);
  private readonly nav = inject(NavController);

  readonly textos = TEXTOS;
  readonly botines = signal<Botin[]>([]);
  readonly thumbs = signal<Record<number, string>>({});
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly incluirInactivos = signal(false);
  readonly busqueda = signal('');

  constructor() {
    addIcons({
      addOutline,
      eyeOffOutline,
      eyeOutline,
      footballOutline,
      footstepsOutline,
      refreshOutline,
      shuffleOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver o buscar se refresca en segundo plano.
    this.cargando.set(this.botines().length === 0 && !this.busqueda());
    this.error.set(null);
    try {
      const lista = await this.repo.listar({
        incluirInactivos: this.incluirInactivos(),
        busqueda: this.busqueda(),
      });
      this.botines.set(lista);
      // Los thumbnails no bloquean el primer render de la lista.
      void this.thumbnails
        .cargar('botin', lista.map((b) => b.id))
        .then((mapa) => this.thumbs.set(mapa))
        .catch(() => undefined);
    } catch {
      this.error.set(this.textos.botines.errorCargar);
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

  cambiarSeccion(valor: string | number | undefined): void {
    if (valor === 'camisetas' || valor === 'botines') {
      // Raíz del tab Armario: reemplaza en vez de apilar.
      void this.nav.navigateRoot(`/tabs/armario/${valor}`, { replaceUrl: true, animated: false });
    }
  }

  abrir(botin: Botin): void {
    void this.router.navigate(['/tabs/armario/botines', botin.id, 'editar']);
  }

  async sortear(): Promise<void> {
    const botin = await this.repo.sortear();
    if (!botin) {
      await this.feedback.error(this.textos.botines.sinActivos);
      return;
    }
    await this.feedback.exito(`${this.textos.botines.sorteado}: ${botin.nombre}`);
    await this.cargar();
  }

  async reiniciarSorteo(): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.botines.reiniciarTitulo,
      this.textos.botines.reiniciarMensaje,
      this.textos.botines.reiniciarSorteo,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.reiniciarSorteo();
    await this.cargar();
  }
}
