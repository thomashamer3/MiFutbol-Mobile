import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonNote,
  IonSelect,
  IonTextarea,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { LockService } from '../../core/auth/lock.service';
import { esPasswordValida } from '../../core/crypto/password.service';
import { PerfilRepository } from '../../core/db/repositories/perfil.repository';
import { DiagnosticsService } from '../../core/diagnostics/diagnostics.service';
import { BackupService, ResumenAlmacenamiento } from '../../core/storage/backup.service';
import { ImportService, ResultadoImportacion } from '../../core/storage/import.service';
import { TEXTOS } from '../../core/i18n/textos';
import { BytesPipe } from '../../shared/pipes/bytes.pipe';
import { Tema, ThemeService } from '../../core/settings/theme.service';
import { FeedbackService } from '../../shared/ui/feedback.service';

/** Suma los arrays de primer nivel del JSON de importación; null si no se puede leer. */
function contarRegistros(texto: string): number | null {
  try {
    const datos: unknown = JSON.parse(texto);
    if (typeof datos !== 'object' || datos === null) {
      return null;
    }
    return Object.values(datos).reduce<number>(
      (total, valor) => total + (Array.isArray(valor) ? valor.length : 0),
      0,
    );
  } catch {
    return null;
  }
}

@Component({
  selector: 'app-ajustes',
  templateUrl: 'ajustes.page.html',
  styleUrls: ['ajustes.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButtons,
    IonBackButton,
    IonButton,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonNote,
    IonTextarea,
    BytesPipe,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AjustesPage {
  private readonly fb = inject(FormBuilder);
  private readonly perfiles = inject(PerfilRepository);
  private readonly lock = inject(LockService);
  private readonly backupService = inject(BackupService);
  private readonly importService = inject(ImportService);
  private readonly diagnostics = inject(DiagnosticsService);
  private readonly themeService = inject(ThemeService);
  private readonly feedback = inject(FeedbackService);

  readonly textos = TEXTOS;
  readonly tema = this.themeService.tema;
  readonly guardando = signal(false);
  readonly seguridadGuardando = signal(false);
  readonly seguridadError = signal<string | null>(null);
  readonly configurada = this.lock.configurada;
  readonly backupCargando = signal(false);
  readonly resumen = signal<ResumenAlmacenamiento | null>(null);
  readonly importando = signal(false);
  readonly importResultado = signal<ResultadoImportacion | null>(null);
  readonly diagnosticos = this.diagnostics.lista;
  readonly temas: readonly { valor: Tema; etiqueta: string }[] = [
    { valor: 'claro', etiqueta: TEXTOS.mas.claro },
    { valor: 'oscuro', etiqueta: TEXTOS.mas.oscuro },
    { valor: 'sistema', etiqueta: TEXTOS.mas.sistema },
  ];

  readonly form = this.fb.nonNullable.group({
    nombre: [''],
    posicion: [''],
    pieHabil: [''],
    alturaCm: [0],
    pesoKg: [0],
  });

  readonly importForm = this.fb.nonNullable.group({
    json: [''],
  });

  readonly passwordForm = this.fb.nonNullable.group({
    actual: [''],
    nueva: [''],
    confirmar: [''],
  });

  ionViewWillEnter(): void {
    void this.cargar();
  }

  cambiarTema(tema: Tema): void {
    void this.themeService.cambiarTema(tema);
  }

  async guardar(): Promise<void> {
    if (this.guardando()) {
      return;
    }
    this.guardando.set(true);
    try {
      const valores = this.form.getRawValue();
      await this.perfiles.guardar({
        nombre: valores.nombre.trim() || 'Jugador',
        posicion: valores.posicion.trim(),
        pieHabil: valores.pieHabil.trim(),
        alturaCm: Number(valores.alturaCm) > 0 ? Number(valores.alturaCm) : null,
        pesoKg: Number(valores.pesoKg) > 0 ? Number(valores.pesoKg) : null,
      });
      await this.feedback.exito(this.textos.ajustes.perfilGuardado);
    } catch {
      await this.feedback.error(this.textos.ajustes.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }

  async guardarPassword(): Promise<void> {
    const { actual, nueva, confirmar } = this.passwordForm.getRawValue();
    this.seguridadError.set(null);
    if (!esPasswordValida(nueva)) {
      this.seguridadError.set(this.textos.ajustes.contrasenaMinimo);
      return;
    }
    if (nueva !== confirmar) {
      this.seguridadError.set(this.textos.ajustes.contrasenaNoCoincide);
      return;
    }

    this.seguridadGuardando.set(true);
    try {
      if (this.configurada()) {
        await this.lock.cambiarPassword(actual, nueva);
      } else {
        await this.lock.configurar(nueva);
      }
      this.passwordForm.reset();
      await this.feedback.exito(this.textos.ajustes.contrasenaGuardada);
    } catch (error) {
      this.seguridadError.set(
        error instanceof Error ? error.message : this.textos.ajustes.contrasenaError,
      );
    } finally {
      this.seguridadGuardando.set(false);
    }
  }

  async crearBackup(): Promise<void> {
    if (this.backupCargando()) {
      return;
    }
    this.backupCargando.set(true);
    try {
      await this.backupService.crearBackup(true);
      await this.cargarResumen();
      await this.feedback.exito(this.textos.ajustes.backupCreado);
    } catch {
      await this.feedback.error(this.textos.ajustes.backupError);
    } finally {
      this.backupCargando.set(false);
    }
  }

  async compartirBackup(): Promise<void> {
    if (this.backupCargando()) {
      return;
    }
    this.backupCargando.set(true);
    try {
      await this.backupService.compartirUltimo();
      await this.feedback.exito(this.textos.ajustes.backupCompartido);
    } catch {
      await this.feedback.error(this.textos.ajustes.backupError);
    } finally {
      this.backupCargando.set(false);
    }
  }

  async restaurarBackup(): Promise<void> {
    const confirmado = await this.feedback.confirmar(
      this.textos.ajustes.restaurarTitulo,
      this.textos.ajustes.restaurarMensaje,
      this.textos.comun.restaurar,
    );
    if (!confirmado) {
      return;
    }

    this.backupCargando.set(true);
    try {
      await this.backupService.restaurarUltimo();
      await this.cargarResumen();
      await this.feedback.exito(this.textos.ajustes.backupRestaurado);
    } catch {
      await this.feedback.error(this.textos.ajustes.backupError);
    } finally {
      this.backupCargando.set(false);
    }
  }

  async cargarArchivoJson(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo || this.importando()) {
      return;
    }
    this.importForm.controls.json.setValue(await archivo.text());
    await this.importarJson();
  }

  async importarJson(): Promise<void> {
    const texto = this.importForm.controls.json.value.trim();
    if (!texto) {
      return;
    }
    const registros = contarRegistros(texto);
    const confirmado = await this.feedback.confirmar(
      this.textos.ajustes.importarJson,
      registros === null
        ? this.textos.ajustes.importarMensaje
        : `${registros} ${this.textos.ajustes.importarRegistros} ${this.textos.ajustes.importarMensaje}`,
      this.textos.ajustes.importarJson,
    );
    if (!confirmado) {
      return;
    }
    this.importando.set(true);
    try {
      const resultado = await this.importService.importarJson(texto);
      this.importResultado.set(resultado);
      await this.cargarResumen();
      if (resultado.errores.length > 0) {
        await this.feedback.error(
          `${this.textos.ajustes.importarOk} Errores: ${resultado.errores.length}`,
        );
      } else {
        await this.feedback.exito(this.textos.ajustes.importarOk);
      }
      this.importForm.reset();
    } catch {
      await this.feedback.error(this.textos.ajustes.importarError);
    } finally {
      this.importando.set(false);
    }
  }

  async cargarResumen(): Promise<void> {
    try {
      this.resumen.set(await this.backupService.resumenAlmacenamiento());
    } catch {
      this.resumen.set(null);
    }
  }

  async quitarPassword(): Promise<void> {
    const { actual } = this.passwordForm.getRawValue();
    this.seguridadError.set(null);
    this.seguridadGuardando.set(true);
    try {
      await this.lock.quitarPassword(actual);
      this.passwordForm.reset();
      await this.feedback.exito(this.textos.ajustes.contrasenaEliminada);
    } catch (error) {
      this.seguridadError.set(
        error instanceof Error ? error.message : this.textos.ajustes.contrasenaError,
      );
    } finally {
      this.seguridadGuardando.set(false);
    }
  }

  private async cargar(): Promise<void> {
    await this.lock.inicializar();
    await this.cargarResumen();
    const perfil = await this.perfiles.obtener();
    if (perfil) {
      this.form.patchValue({
        nombre: perfil.nombre,
        posicion: perfil.posicion,
        pieHabil: perfil.pieHabil,
        alturaCm: perfil.alturaCm ?? 0,
        pesoKg: perfil.pesoKg ?? 0,
      });
    }
  }
}
