import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonLabel,
  IonNote,
  IonSearchbar,
  IonSpinner,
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
  refreshOutline,
  shirtOutline,
  shuffleOutline,
} from 'ionicons/icons';

import { CamisetaRepository } from '../../../core/db/repositories/camiseta.repository';
import { ThumbnailService } from '../../../core/platform/thumbnail.service';
import { TEXTOS } from '../../../core/i18n/textos';
import { Camiseta } from '../../../shared/models/entidades';
import { DineroPipe } from '../../../shared/pipes/dinero.pipe';
import { FeedbackService } from '../../../shared/ui/feedback.service';

@Component({
  selector: 'app-camisetas',
  templateUrl: 'camisetas.page.html',
  styleUrls: ['camisetas.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonContent,
    IonSearchbar,
    IonButton,
    IonButtons,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonCard,
    IonCardContent,
    IonBadge,
    IonNote,
    IonSpinner,
    IonFab,
    IonFabButton,
    IonIcon,
    DineroPipe,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CamisetasPage {
  private readonly repo = inject(CamisetaRepository);
  private readonly thumbnails = inject(ThumbnailService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);
  private readonly nav = inject(NavController);

  readonly textos = TEXTOS;
  readonly camisetas = signal<Camiseta[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly incluirInactivas = signal(false);
  readonly busqueda = signal('');
  readonly thumbs = signal<Record<number, string[]>>({});

  constructor() {
    addIcons({
      addOutline,
      eyeOffOutline,
      eyeOutline,
      refreshOutline,
      shirtOutline,
      shuffleOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    // Spinner solo en la primera carga; al volver o buscar se refresca en segundo plano.
    this.cargando.set(this.camisetas().length === 0 && !this.busqueda());
    this.error.set(null);
    try {
      const lista = await this.repo.listar({
        incluirInactivas: this.incluirInactivas(),
        busqueda: this.busqueda(),
      });
      this.camisetas.set(lista);
      // Los thumbnails no bloquean el primer render de la lista.
      void this.thumbnails
        .cargarVarias('camiseta', lista.map((c) => c.id), 2)
        .then((mapa) => this.thumbs.set(mapa))
        .catch(() => undefined);
    } catch {
      this.error.set(this.textos.camisetas.errorCargar);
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

  cambiarSeccion(valor: string | number | undefined): void {
    if (valor === 'camisetas' || valor === 'botines') {
      // Raíz del tab Armario: reemplaza en vez de apilar.
      void this.nav.navigateRoot(`/tabs/armario/${valor}`, { replaceUrl: true, animated: false });
    }
  }

  abrir(camiseta: Camiseta): void {
    void this.router.navigate(['/tabs/armario/camisetas', camiseta.id]);
  }

  async sortear(): Promise<void> {
    const camiseta = await this.repo.sortear();
    if (!camiseta) {
      await this.feedback.error(this.textos.camisetas.sinActivas);
      return;
    }
    await this.feedback.exito(`${this.textos.camisetas.sorteada}: ${camiseta.nombre}`);
    await this.cargar();
  }

  async reiniciarSorteo(): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.camisetas.reiniciarTitulo,
      this.textos.camisetas.reiniciarMensaje,
      this.textos.camisetas.reiniciarSorteo,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.reiniciarSorteo();
    await this.cargar();
  }
}
