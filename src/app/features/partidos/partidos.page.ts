import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  IonBadge,
  IonButton,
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
  IonSegment,
  IonSegmentButton,
  IonThumbnail,
  IonImg,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import type { InfiniteScrollCustomEvent, RefresherCustomEvent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, footballOutline, star, starOutline } from 'ionicons/icons';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';

import { DatabaseService } from '../../core/db/database.service';
import { DiagnosticsService } from '../../core/diagnostics/diagnostics.service';
import { PartidoRepository } from '../../core/db/repositories/partido.repository';
import { ThumbnailService } from '../../core/platform/thumbnail.service';
import { TEXTOS } from '../../core/i18n/textos';
import { PartidoConRelaciones, TipoPartido } from '../../shared/models/entidades';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { ResultadoPartidoPipe } from '../../shared/pipes/resultado-partido.pipe';

type Filtro = 'todos' | 'favoritos' | 'torneo' | 'borradores';
const FILTROS: readonly Filtro[] = ['todos', 'favoritos', 'torneo', 'borradores'];

@Component({
  selector: 'app-partidos',
  templateUrl: 'partidos.page.html',
  styleUrls: ['partidos.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonSearchbar,
    IonSegment,
    IonSegmentButton,
    IonThumbnail,
    IonImg,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonNote,
    IonButton,
    IonSpinner,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonRefresher,
    IonRefresherContent,
    IonIcon,
    IonFab,
    IonFabButton,
    RouterLink,
    ResultadoPartidoPipe,
    FechaPartidoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartidosPage {
  private readonly repo = inject(PartidoRepository);
  private readonly db = inject(DatabaseService);
  private readonly diagnostics = inject(DiagnosticsService);
  private readonly thumbnails = inject(ThumbnailService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly busqueda$ = new Subject<string>();
  /** Valor de `db.escrituras()` en la última carga; -1 si nunca se cargó. */
  private escriturasCargadas = -1;

  readonly textos = TEXTOS;
  readonly partidos = signal<PartidoConRelaciones[]>([]);
  readonly cargando = signal(true);
  readonly cargandoMas = signal(false);
  readonly error = signal<string | null>(null);
  readonly hayMas = signal(true);
  readonly filtro = signal<Filtro>('todos');
  readonly busqueda = signal('');
  readonly thumbs = signal<Record<number, string>>({});

  constructor() {
    addIcons({ addOutline, footballOutline, star, starOutline });
    this.busqueda$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((valor) => {
        this.busqueda.set(valor);
        void this.recargar();
      });
    // Inicio abre directamente los borradores con ?filtro=borradores.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const filtro = params.get('filtro');
      if (filtro) {
        this.cambiarFiltro(filtro);
      }
    });
  }

  ionViewWillEnter(): void {
    // Sin escrituras nuevas se conservan las páginas cargadas y el scroll.
    if (this.escriturasCargadas !== this.db.escrituras()) {
      void this.recargar();
    }
  }

  async refrescar(evento: RefresherCustomEvent): Promise<void> {
    await this.recargar();
    await evento.target.complete();
  }

  async cargarMasScroll(evento: InfiniteScrollCustomEvent): Promise<void> {
    await this.cargarMas();
    await evento.target.complete();
  }

  buscar(valor: string): void {
    this.busqueda$.next(valor);
  }

  /** Desde el segmento: se quita ?filtro de la URL para que el acceso de Inicio vuelva a emitir. */
  elegirFiltro(valor: string | number | undefined): void {
    if (this.route.snapshot.queryParamMap.has('filtro')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { filtro: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
    this.cambiarFiltro(valor);
  }

  private cambiarFiltro(valor: string | number | undefined): void {
    if (FILTROS.includes(valor as Filtro) && valor !== this.filtro()) {
      this.filtro.set(valor as Filtro);
      void this.recargar();
    }
  }

  async recargar(): Promise<void> {
    // El spinner solo aparece en la primera carga; después se refresca en silencio.
    this.cargando.set(this.partidos().length === 0);
    this.error.set(null);
    this.escriturasCargadas = this.db.escrituras();
    try {
      const lista = await this.repo.listar(this.filtros());
      this.partidos.set(lista);
      this.hayMas.set(lista.length >= 50);
      this.diagnostics.marcar('list-ready');
      // Los thumbnails no bloquean el primer render de la lista.
      void this.cargarThumbs(lista);
    } catch {
      this.escriturasCargadas = -1;
      this.error.set(this.textos.partidos.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  async cargarMas(): Promise<void> {
    const ultimo = this.partidos().at(-1);
    if (!ultimo || this.cargandoMas()) {
      return;
    }

    this.cargandoMas.set(true);
    try {
      const lista = await this.repo.listar({
        ...this.filtros(),
        cursorFecha: ultimo.fechaHora,
        cursorId: ultimo.id,
      });
      this.partidos.update((actuales) => [...actuales, ...lista]);
      this.hayMas.set(lista.length >= 50);
      this.diagnostics.marcar('list-ready');
      // Los thumbnails de la página siguiente se anexan sin bloquear la lista.
      void this.thumbnails
        .cargar('partido', lista.map((p) => p.id))
        .then((nuevos) => this.thumbs.update((actuales) => ({ ...actuales, ...nuevos })))
        .catch(() => undefined);
    } catch {
      this.error.set(this.textos.partidos.errorCargar);
    } finally {
      this.cargandoMas.set(false);
    }
  }

  private async cargarThumbs(lista: readonly PartidoConRelaciones[]): Promise<void> {
    const mapa = await this.thumbnails.cargar('partido', lista.map((p) => p.id));
    this.thumbs.set(mapa);
  }

  private filtros(): {
    busqueda: string;
    soloFavoritos: boolean;
    incluirBorradores: boolean;
    soloBorradores: boolean;
    tipoPartido?: TipoPartido;
  } {
    return {
      busqueda: this.busqueda(),
      soloFavoritos: this.filtro() === 'favoritos',
      incluirBorradores: true,
      soloBorradores: this.filtro() === 'borradores',
      tipoPartido: this.filtro() === 'torneo' ? 2 : undefined,
    };
  }
}

