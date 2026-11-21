import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { BotinRepository } from '../../../core/db/repositories/botin.repository';
import { TEXTOS } from '../../../core/i18n/textos';
import { aCentavos, aPesos } from '../../../core/utils/dinero';
import { CambiosBotin } from '../../../shared/models/entidades';
import { FeedbackService } from '../../../shared/ui/feedback.service';
import { PhotoPickerComponent } from '../../../shared/ui/photo-picker.component';

@Component({
  selector: 'app-botin-form',
  templateUrl: 'botin-form.page.html',
  styleUrls: ['botin-form.page.scss'],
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
    IonCheckbox,
    IonNote,
    IonSpinner,
    ReactiveFormsModule,
    PhotoPickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BotinFormPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(BotinRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input<string | undefined>('');
  readonly textos = TEXTOS;
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly esEdicion = computed(() => (this.id()?.length ?? 0) > 0);
  readonly botinId = computed(() => Number(this.id() ?? 0));

  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    marca: [''],
    modelo: [''],
    talla: [''],
    superficie: [''],
    estadoFisico: [''],
    fechaCompra: [''],
    costo: [0, [Validators.min(0)]],
    activa: [true],
  });

  ngOnInit(): void {
    if (this.esEdicion()) {
      void this.cargar();
    }
  }

  async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const botin = await this.repo.obtener(this.botinId());
      if (!botin) {
        await this.feedback.error(this.textos.botines.errorCargar);
        this.form.markAsPristine();
        await this.router.navigateByUrl('/tabs/armario/botines', { replaceUrl: true });
        return;
      }
      this.form.patchValue({
        nombre: botin.nombre,
        marca: botin.marca,
        modelo: botin.modelo,
        talla: botin.talla,
        superficie: botin.superficie,
        estadoFisico: botin.estadoFisico,
        fechaCompra: botin.fechaCompra,
        costo: aPesos(botin.costoCentavos),
        activa: botin.activa,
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
      const datos: CambiosBotin = {
        nombre: valores.nombre.trim(),
        marca: valores.marca.trim(),
        modelo: valores.modelo.trim(),
        talla: valores.talla.trim(),
        superficie: valores.superficie.trim(),
        estadoFisico: valores.estadoFisico.trim(),
        fechaCompra: valores.fechaCompra,
        costoCentavos: aCentavos(valores.costo),
        activa: valores.activa,
      };

      if (this.esEdicion()) {
        await this.repo.actualizar(this.botinId(), datos);
      } else {
        await this.repo.crear({ ...datos, nombre: datos.nombre ?? '' });
      }
      await this.feedback.exito(this.textos.botines.guardado);
      this.form.markAsPristine();
      await this.router.navigateByUrl('/tabs/armario/botines', { replaceUrl: true });
    } catch {
      await this.feedback.error(this.textos.botines.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }

  async marcarPredeterminado(): Promise<void> {
    if (!this.esEdicion()) {
      return;
    }
    await this.repo.establecerPredeterminado(this.botinId());
    await this.feedback.exito(this.textos.botines.predeterminado);
  }

  async eliminar(): Promise<void> {
    if (!this.esEdicion()) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.botines.eliminarTitulo,
      this.textos.botines.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.eliminar(this.botinId());
    await this.feedback.deshacer(this.textos.botines.eliminado, () =>
      this.repo.restaurar(this.botinId()),
    );
    this.form.markAsPristine();
    await this.router.navigateByUrl('/tabs/armario/botines', { replaceUrl: true });
  }
}
