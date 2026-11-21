import { ChangeDetectionStrategy, Component, Injector, computed, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationError, Router } from '@angular/router';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { filter, take } from 'rxjs';

import { DatabaseService } from './core/db/database.service';
import { DiagnosticsService } from './core/diagnostics/diagnostics.service';
import { LockService } from './core/auth/lock.service';
import { ThemeService } from './core/settings/theme.service';
import { reportarError, reportarErrorDeArranque } from './core/platform/boot';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  imports: [IonApp, IonRouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  private readonly database = inject(DatabaseService);
  private readonly diagnostics = inject(DiagnosticsService);
  private readonly lock = inject(LockService);
  /** Para resolver los servicios de fondo, que se cargan diferidos. */
  private readonly injector = inject(Injector);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);

  /** Aviso persistente cuando la base local no abrió (antes: pantalla vacía). */
  readonly baseDatosNoDisponible = computed(() => {
    const estado = this.database.estado();
    return estado === 'error' || estado === 'no-disponible';
  });
  readonly mensajeBaseDatos = computed(
    () => this.database.error() ?? 'No se pudo abrir la base de datos local.',
  );
  readonly reintentando = signal(false);
  private tareasDeFondoProgramadas = false;

  constructor() {
    this.diagnostics.marcar('startup');
    void this.theme.inicializar();
    void this.lock.inicializar().catch(() => undefined);
    void this.database.inicializar().catch((error: unknown) => {
      reportarError(error);
    });

    this.router.events
      .pipe(
        filter((evento): evento is NavigationEnd => evento instanceof NavigationEnd),
        take(1),
      )
      .subscribe(() => {
        this.programarTareasDeFondo();
      });

    this.router.events
      .pipe(
        filter((evento): evento is NavigationError => evento instanceof NavigationError),
        take(1),
      )
      .subscribe((evento) => {
        console.error('Fallo de navegación inicial', evento.error);
        reportarErrorDeArranque('No se pudo abrir la pantalla de inicio.', evento.error);
      });
  }

  async reintentar(): Promise<void> {
    if (this.reintentando()) {
      return;
    }

    this.reintentando.set(true);
    try {
      await this.database.reintentar();
      if (this.database.estado() !== 'abierta') {
        return;
      }
      await this.router.navigateByUrl('/tabs/inicio', { replaceUrl: true });
      this.tareasDeFondoProgramadas = false;
      this.programarTareasDeFondo();
    } catch (error) {
      console.error('No se pudo reintentar abrir la base de datos', error);
    } finally {
      this.reintentando.set(false);
    }
  }

  private programarTareasDeFondo(): void {
    if (this.tareasDeFondoProgramadas) {
      return;
    }
    this.tareasDeFondoProgramadas = true;

    const iniciar = (): void => {
      void this.ejecutarTareasDeFondo();
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      window.requestIdleCallback(iniciar, { timeout: 3000 });
      return;
    }

    setTimeout(iniciar, 800);
  }

  private async ejecutarTareasDeFondo(): Promise<void> {
    try {
      await this.database.inicializar();
      if (this.database.estado() !== 'abierta') {
        return;
      }

      // import() dinámico: estos servicios (y sus dependencias) quedan fuera
      // del bundle inicial; sólo hacen falta después de la primera pantalla.
      const [{ MaintenanceService }, { BackupService }, { SyncService }] = await Promise.all([
        import('./core/maintenance/maintenance.service'),
        import('./core/storage/backup.service'),
        import('./core/sync/sync.service'),
      ]);
      const maintenance = this.injector.get(MaintenanceService);
      const backup = this.injector.get(BackupService);
      const sync = this.injector.get(SyncService);

      await maintenance.purgarPapelera();
      await maintenance.optimizarBaseDatos();
      await backup.autoBackupSiCorresponde();
      await sync.inicializar();
      await sync.autoSyncSiCorresponde();
    } catch (error) {
      console.error('[AppComponent] Tareas de fondo omitidas.', error);
    }
  }
}
