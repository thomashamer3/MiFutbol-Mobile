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

import { CamisetaRepository } from '../../../core/db/repositories/camiseta.repository';
import { TEXTOS } from '../../../core/i18n/textos';
import { aCentavos, aPesos } from '../../../core/utils/dinero';
import { CambiosCamiseta } from '../../../shared/models/entidades';
import { FeedbackService } from '../../../shared/ui/feedback.service';
import { PhotoPickerComponent } from '../../../shared/ui/photo-picker.component';

@Component({
  selector: 'app-camiseta-form',
  templateUrl: 'camiseta-form.page.html',
  styleUrls: ['camiseta-form.page.scss'],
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
export class CamisetaFormPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(CamisetaRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input<string | undefined>('');
  /** `?volver=/tabs/...`: a dónde regresar al guardar (p. ej. el formulario de partido). */
  readonly volver = input<string | undefined>();
  readonly textos = TEXTOS;
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly esEdicion = computed(() => (this.id()?.length ?? 0) > 0);
  readonly camisetaId = computed(() => Number(this.id() ?? 0));

  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    colorPrincipal: [''],
    colorSecundario: [''],
    marca: [''],
    modelo: [''],
    temporada: [''],
    estadoFisico: [''],
    fechaCompra: [''],
    costo: [0, [Validators.min(0)]],
    proveedor: [''],
    fueRegalo: [false],
    regaloDe: [''],
    observaciones: [''],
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
      const camiseta = await this.repo.obtener(Number(this.id() ?? 0));
      if (!camiseta) {
        await this.feedback.error(this.textos.camisetas.noEncontrada);
        await this.router.navigateByUrl('/tabs/armario/camisetas', { replaceUrl: true });
        return;
      }

      this.form.patchValue({
        nombre: camiseta.nombre,
        colorPrincipal: camiseta.colorPrincipal,
        colorSecundario: camiseta.colorSecundario,
        marca: camiseta.marca,
        modelo: camiseta.modelo,
        temporada: camiseta.temporada,
        estadoFisico: camiseta.estadoFisico,
        fechaCompra: camiseta.fechaCompra,
        costo: aPesos(camiseta.costoCentavos),
        proveedor: camiseta.proveedor,
        fueRegalo: camiseta.fueRegalo,
        regaloDe: camiseta.regaloDe,
        observaciones: camiseta.observaciones,
        activa: camiseta.activa,
      });
    } catch {
      await this.feedback.error(this.textos.camisetas.errorCargar);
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
      const datos: CambiosCamiseta = {
        nombre: valores.nombre.trim(),
        colorPrincipal: valores.colorPrincipal.trim(),
        colorSecundario: valores.colorSecundario.trim(),
        marca: valores.marca.trim(),
        modelo: valores.modelo.trim(),
        temporada: valores.temporada.trim(),
        estadoFisico: valores.estadoFisico.trim(),
        fechaCompra: valores.fechaCompra,
        costoCentavos: aCentavos(valores.costo),
        proveedor: valores.proveedor.trim(),
        fueRegalo: valores.fueRegalo,
        regaloDe: valores.regaloDe.trim(),
        observaciones: valores.observaciones.trim(),
        activa: valores.activa,
      };

      let camisetaId = Number(this.id() ?? 0);
      if (this.esEdicion()) {
        await this.repo.actualizar(camisetaId, datos);
      } else {
        camisetaId = (await this.repo.crear({ ...datos, nombre: datos.nombre ?? '' })).id;
      }
      // Sin cambios pendientes: el guard de salida no debe preguntar tras guardar.
      this.form.markAsPristine();

      const volver = this.volver();
      if (volver?.startsWith('/tabs/')) {
        await this.router.navigateByUrl(volver, { replaceUrl: true });
      } else {
        await this.router.navigate(['/tabs/armario/camisetas', camisetaId], { replaceUrl: true });
      }

      await this.feedback.exito(this.textos.camisetas.guardada);
    } catch {
      await this.feedback.error(this.textos.camisetas.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }
}
