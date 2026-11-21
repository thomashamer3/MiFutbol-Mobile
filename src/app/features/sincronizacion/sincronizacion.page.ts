import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';

import { ConflictoSync, SyncService } from '../../core/sync/sync.service';
import { TEXTOS } from '../../core/i18n/textos';
import { FechaPartidoPipe } from '../../shared/pipes/fecha-partido.pipe';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-sincronizacion',
  templateUrl: 'sincronizacion.page.html',
  styleUrls: ['sincronizacion.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonInput,
    IonButton,
    IonNote,
    IonSpinner,
    IonToggle,
    IonList,
    IonItem,
    IonLabel,
    FechaPartidoPipe,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SincronizacionPage {
  private readonly fb = inject(FormBuilder);
  private readonly feedback = inject(FeedbackService);
  readonly sync = inject(SyncService);

  readonly textos = TEXTOS;
  readonly conflictos = signal<ConflictoSync[]>([]);
  readonly guardando = signal(false);

  readonly form = this.fb.nonNullable.group({
    url: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  ionViewWillEnter(): void {
    void this.inicializar();
  }

  async iniciarSesion(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    try {
      const { url, email, password } = this.form.getRawValue();
      await this.sync.login(url, email, password);
      this.form.controls.password.reset();
      await this.cargarConflictos();
      await this.feedback.exito(this.textos.sincronizacion.loginOk);
    } catch (error) {
      await this.feedback.error(
        error instanceof Error ? error.message : this.textos.sincronizacion.conectarError,
      );
    } finally {
      this.guardando.set(false);
    }
  }

  async sincronizar(): Promise<void> {
    this.guardando.set(true);
    await this.sync.sincronizar();
    await this.cargarConflictos();
    if (this.sync.error()) {
      await this.feedback.error(this.sync.error() ?? this.textos.sincronizacion.syncError);
    } else {
      await this.feedback.exito(this.textos.sincronizacion.syncOk);
    }
    this.guardando.set(false);
  }

  async subirTodos(): Promise<void> {
    this.guardando.set(true);
    await this.sync.subirTodos();
    await this.cargarConflictos();
    if (this.sync.error()) {
      await this.feedback.error(this.sync.error() ?? this.textos.sincronizacion.syncError);
    } else {
      await this.feedback.exito(this.textos.sincronizacion.syncOk);
    }
    this.guardando.set(false);
  }

  async cambiarAutoSync(activo: boolean): Promise<void> {
    await this.sync.cambiarAutoSync(activo);
  }

  async resolver(uuid: string, decision: 'local' | 'remoto'): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.sincronizacion.conflictoTitulo,
      decision === 'local'
        ? 'Se conservará la versión de este dispositivo.'
        : 'Se aplicará la versión del servidor.',
      decision === 'local'
        ? this.textos.sincronizacion.conservarLocal
        : this.textos.sincronizacion.usarRemoto,
    );
    if (!confirmado) {
      return;
    }
    await this.sync.resolverConflicto(uuid, decision);
    await this.cargarConflictos();
  }

  async cerrarSesion(): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.sincronizacion.logout,
      'Se quitará el token de este dispositivo.',
      this.textos.sincronizacion.logout,
    );
    if (!confirmado) {
      return;
    }
    await this.sync.logout();
    await this.feedback.exito(this.textos.sincronizacion.logoutOk);
  }

  private async inicializar(): Promise<void> {
    await this.sync.inicializar();
    await this.cargarConflictos();
  }

  private async cargarConflictos(): Promise<void> {
    this.conflictos.set(await this.sync.listarConflictos());
    await this.sync.actualizarEstado();
  }
}
