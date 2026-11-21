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
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import {
  CATEGORIAS_FINANZAS,
  FinanciamientoRepository,
} from '../../core/db/repositories/financiamiento.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { aCentavos, aPesos } from '../../core/utils/dinero';
import { Financiamiento } from '../../shared/models/entidades';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-finanza-form',
  templateUrl: 'finanza-form.page.html',
  styleUrls: ['finanza-form.page.scss'],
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
    IonSelect,
    IonSelectOption,
    IonSpinner,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinanzaFormPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(FinanciamientoRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input<string | undefined>('');
  readonly textos = TEXTOS;
  readonly categorias = CATEGORIAS_FINANZAS;
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly movimiento = signal<Financiamiento | null>(null);
  readonly esEdicion = computed(() => (this.id()?.length ?? 0) > 0);
  readonly movimientoId = computed(() => Number(this.id() ?? 0));

  readonly form = this.fb.nonNullable.group({
    tipo: [1],
    categoria: [1],
    descripcion: ['', [Validators.required]],
    fecha: [new Date().toISOString().slice(0, 10)],
    monto: [0, [Validators.required, Validators.min(0.01)]],
    itemEspecifico: [''],
  });

  ngOnInit(): void {
    if (this.esEdicion()) {
      void this.cargar();
    }
  }

  async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const movimiento = await this.repo.obtener(this.movimientoId());
      if (!movimiento) {
        await this.feedback.error(this.textos.finanzas.errorCargar);
        this.form.markAsPristine();
        await this.router.navigateByUrl('/tabs/mas/finanzas', { replaceUrl: true });
        return;
      }
      this.movimiento.set(movimiento);
      this.form.patchValue({
        tipo: movimiento.tipo,
        categoria: movimiento.categoria,
        descripcion: movimiento.descripcion,
        fecha: movimiento.fecha.slice(0, 10),
        monto: aPesos(movimiento.montoCentavos),
        itemEspecifico: movimiento.itemEspecifico ?? '',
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
        tipo: (Number(valores.tipo) === 2 ? 2 : 1) as 1 | 2,
        categoria: Number(valores.categoria),
        descripcion: valores.descripcion.trim(),
        fecha: valores.fecha,
        montoCentavos: aCentavos(valores.monto),
        itemEspecifico: valores.itemEspecifico.trim(),
      };
      const actual = this.movimiento();
      if (actual) {
        await this.repo.actualizar(actual.id, datos);
      } else {
        await this.repo.crear(datos);
      }
      await this.feedback.exito(this.textos.finanzas.guardado);
      this.form.markAsPristine();
      await this.router.navigateByUrl('/tabs/mas/finanzas', { replaceUrl: true });
    } catch {
      await this.feedback.error(this.textos.finanzas.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(): Promise<void> {
    const actual = this.movimiento();
    if (!actual) {
      return;
    }
    const confirmado = await this.feedback.confirmar(
      this.textos.finanzas.eliminarTitulo,
      this.textos.finanzas.eliminarMensaje,
      this.textos.comun.eliminar,
    );
    if (!confirmado) {
      return;
    }
    await this.repo.eliminar(actual.id);
    await this.feedback.deshacer(this.textos.finanzas.eliminado, () =>
      this.repo.restaurar(actual.id),
    );
    this.form.markAsPristine();
    await this.router.navigateByUrl('/tabs/mas/finanzas', { replaceUrl: true });
  }
}
