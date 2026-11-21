import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { RecordatorioRepository } from '../../core/db/repositories/recordatorio.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { NotificationService } from '../../core/platform/notification.service';
import { aInputFechaHora, desdeInputFechaHora } from '../../core/utils/fechas';
import { Recordatorio } from '../../shared/models/entidades';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-recordatorio-form',
  templateUrl: 'recordatorio-form.page.html',
  styleUrls: ['recordatorio-form.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonFooter,
    IonButtons,
    IonBackButton,
    IonButton,
    IonInput,
    IonTextarea,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordatorioFormPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(RecordatorioRepository);
  private readonly notifications = inject(NotificationService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input<string | undefined>('');
  readonly textos = TEXTOS;
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly recordatorio = signal<Recordatorio | null>(null);
  readonly esEdicion = computed(() => (this.id()?.length ?? 0) > 0);
  readonly recordatorioId = computed(() => Number(this.id() ?? 0));

  readonly form = this.fb.nonNullable.group({
    titulo: ['', [Validators.required]],
    descripcion: [''],
    fechaHora: [aInputFechaHora(new Date().toISOString()), [Validators.required]],
    tematica: [''],
    recurrente: [''],
  });

  ngOnInit(): void {
    if (this.esEdicion()) {
      void this.cargar();
    }
  }

  async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const recordatorio = await this.repo.obtener(this.recordatorioId());
      if (!recordatorio) {
        await this.feedback.error(this.textos.recordatorios.errorCargar);
        this.form.markAsPristine();
        await this.router.navigateByUrl('/tabs/mas/recordatorios', { replaceUrl: true });
        return;
      }
      this.recordatorio.set(recordatorio);
      this.form.patchValue({
        titulo: recordatorio.titulo,
        descripcion: recordatorio.descripcion,
        fechaHora: aInputFechaHora(recordatorio.fechaHora),
        tematica: recordatorio.tematica,
        recurrente: recordatorio.recurrente,
      });
    } finally {
      this.cargando.set(false);
    }
  }

  async guardar(): Promise<void> {
    if (this.guardando()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    try {
      const valores = this.form.getRawValue();
      const datos = {
        titulo: valores.titulo.trim(),
        descripcion: valores.descripcion.trim(),
        fechaHora: desdeInputFechaHora(valores.fechaHora),
        tematica: valores.tematica.trim(),
        recurrente: valores.recurrente,
      };
      const actual = this.recordatorio();
      if (actual) {
        await this.notifications.cancelar(actual);
        const actualizado = await this.repo.actualizar(actual.id, datos);
        const notificacionId = await this.notifications.programar(actualizado);
        if (notificacionId) {
          await this.repo.actualizar(actualizado.id, { notificacionId });
        }
      } else {
        const creado = await this.repo.crear(datos);
        const notificacionId = await this.notifications.programar(creado);
        if (notificacionId) {
          await this.repo.actualizar(creado.id, { notificacionId });
        }
      }
      await this.feedback.exito(this.textos.recordatorios.guardado);
      this.form.markAsPristine();
      await this.router.navigateByUrl('/tabs/mas/recordatorios', { replaceUrl: true });
    } catch {
      await this.feedback.error(this.textos.recordatorios.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(): Promise<void> {
    const actual = this.recordatorio();
    if (!actual) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.recordatorios.eliminarTitulo,
      this.textos.recordatorios.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.notifications.cancelar(actual);
    await this.repo.eliminar(actual.id);
    await this.feedback.deshacer(this.textos.recordatorios.eliminado, () =>
      this.repo.restaurar(actual.id),
    );
    this.form.markAsPristine();
    await this.router.navigateByUrl('/tabs/mas/recordatorios', { replaceUrl: true });
  }
}
