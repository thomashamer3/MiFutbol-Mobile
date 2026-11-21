import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { CamisetaRepository } from '../../core/db/repositories/camiseta.repository';
import { LesionRepository } from '../../core/db/repositories/lesion.repository';
import { RecordatorioRepository } from '../../core/db/repositories/recordatorio.repository';
import { NotificationService } from '../../core/platform/notification.service';
import { TEXTOS } from '../../core/i18n/textos';
import { Camiseta, Lesion, Recordatorio } from '../../shared/models/entidades';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-lesion-form',
  templateUrl: 'lesion-form.page.html',
  styleUrls: ['lesion-form.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButtons,
    IonBackButton,
    IonButton,
    IonInput,
    IonTextarea,
    IonNote,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LesionFormPage {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(LesionRepository);
  private readonly camisetasRepo = inject(CamisetaRepository);
  private readonly recordatoriosRepo = inject(RecordatorioRepository);
  private readonly notifications = inject(NotificationService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly textos = TEXTOS;
  readonly camisetas = signal<Camiseta[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly lesion = signal<Lesion | null>(null);

  readonly form = this.fb.nonNullable.group({
    tipo: ['', [Validators.required]],
    descripcion: ['', [Validators.required]],
    fecha: [new Date().toISOString().slice(0, 10), [Validators.required]],
    camisetaId: [0],
    estado: ['Activa'],
    recordatorioFecha: [''],
  });

  async ionViewWillEnter(): Promise<void> {
    this.cargando.set(true);
    try {
      const [camisetas, id] = await Promise.all([
        this.camisetasRepo.listar({ incluirInactivas: true }),
        Promise.resolve(this.idLesion()),
      ]);
      this.camisetas.set(camisetas);
      if (id > 0) {
        const lesion = await this.repo.obtener(id);
        if (!lesion) {
          await this.feedback.error(this.textos.lesiones.errorCargar);
          this.form.markAsPristine();
          await this.router.navigateByUrl('/tabs/mas/lesiones', { replaceUrl: true });
          return;
        }
        this.lesion.set(lesion);
        const recordatorio = lesion.recordatorioId
          ? await this.recordatoriosRepo.obtener(lesion.recordatorioId)
          : null;
        this.form.patchValue({
          tipo: lesion.tipo,
          descripcion: lesion.descripcion,
          fecha: lesion.fecha.slice(0, 10),
          camisetaId: lesion.camisetaId ?? 0,
          estado: lesion.estado,
          recordatorioFecha: recordatorio ? recordatorio.fechaHora.slice(0, 10) : '',
        });
      }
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
        tipo: valores.tipo.trim(),
        descripcion: valores.descripcion.trim(),
        fecha: valores.fecha,
        camisetaId: Number(valores.camisetaId) > 0 ? Number(valores.camisetaId) : null,
        estado: valores.estado,
      };
      const actual = this.lesion();
      const guardada = actual
        ? await this.repo.actualizar(actual.id, datos)
        : await this.repo.crear(datos);
      await this.sincronizarRecordatorio(guardada, valores.recordatorioFecha);
      await this.feedback.exito(this.textos.lesiones.guardada);
      this.form.markAsPristine();
      await this.router.navigateByUrl('/tabs/mas/lesiones', { replaceUrl: true });
    } catch {
      await this.feedback.error(this.textos.lesiones.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(): Promise<void> {
    const actual = this.lesion();
    if (!actual) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.lesiones.eliminarTitulo,
      this.textos.lesiones.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.eliminar(actual.id);
    if (actual.recordatorioId) {
      const recordatorio = await this.recordatoriosRepo.obtener(actual.recordatorioId);
      if (recordatorio) {
        await this.notifications.cancelar(recordatorio);
        await this.recordatoriosRepo.eliminar(recordatorio.id);
      }
    }
    await this.feedback.deshacer(this.textos.lesiones.eliminada, () =>
      this.repo.restaurar(actual.id),
    );
    this.form.markAsPristine();
    await this.router.navigateByUrl('/tabs/mas/lesiones', { replaceUrl: true });
  }

  private async sincronizarRecordatorio(lesion: Lesion, fecha: string): Promise<void> {
    const existente = lesion.recordatorioId
      ? await this.recordatoriosRepo.obtener(lesion.recordatorioId)
      : null;

    if (!fecha) {
      if (existente) {
        await this.notifications.cancelar(existente);
        await this.recordatoriosRepo.eliminar(existente.id);
        await this.repo.actualizar(lesion.id, { recordatorioId: null });
      }
      return;
    }

    const fechaHora = new Date(`${fecha}T09:00:00`).toISOString();
    const titulo = `Recuperación: ${lesion.tipo}`;
    const descripcion = lesion.descripcion;

    let recordatorio: Recordatorio;
    if (existente) {
      await this.notifications.cancelar(existente);
      recordatorio =
        (await this.recordatoriosRepo.actualizar(existente.id, {
          titulo,
          descripcion,
          fechaHora,
          tematica: 'Lesión',
          completado: false,
          notificacionId: '',
        })) ?? existente;
    } else {
      recordatorio = await this.recordatoriosRepo.crear({
        titulo,
        descripcion,
        fechaHora,
        tematica: 'Lesión',
      });
      await this.repo.actualizar(lesion.id, { recordatorioId: recordatorio.id });
    }

    const notificacionId = await this.notifications.programar(recordatorio);
    if (notificacionId) {
      await this.recordatoriosRepo.actualizar(recordatorio.id, { notificacionId });
    }
  }

  private idLesion(): number {
    const url = this.router.url;
    const coincidencia = /\/lesiones\/(\d+)\/editar/.exec(url);
    return coincidencia ? Number(coincidencia[1]) : 0;
  }
}
