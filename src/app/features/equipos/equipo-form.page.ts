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
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { EquipoRepository } from '../../core/db/repositories/equipo.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { CambiosEquipo } from '../../shared/models/entidades';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-equipo-form',
  templateUrl: 'equipo-form.page.html',
  styleUrls: ['equipo-form.page.scss'],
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
    IonCheckbox,
    IonNote,
    IonSpinner,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EquipoFormPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(EquipoRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input<string | undefined>('');
  readonly textos = TEXTOS;
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly esEdicion = computed(() => (this.id()?.length ?? 0) > 0);

  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    tipo: [1],
    tipoFutbol: [5],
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
      const equipo = await this.repo.obtener(Number(this.id() ?? 0));
      if (!equipo) {
        await this.feedback.error(this.textos.equipos.noEncontrado);
        await this.router.navigateByUrl('/tabs/mas/equipos', { replaceUrl: true });
        return;
      }
      this.form.patchValue({
        nombre: equipo.nombre,
        tipo: equipo.tipo,
        tipoFutbol: equipo.tipoFutbol,
        activa: equipo.activa,
      });
    } catch {
      await this.feedback.error(this.textos.equipos.errorCargar);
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
      const tipo: 1 | 2 = valores.tipo === 2 ? 2 : 1;
      const formato = Number(valores.tipoFutbol);
      const tipoFutbol: 5 | 7 | 8 | 11 =
        formato === 7 || formato === 8 || formato === 11 ? formato : 5;
      const datos: CambiosEquipo = {
        nombre: valores.nombre.trim(),
        tipo,
        tipoFutbol,
        activa: valores.activa,
      };

      if (this.esEdicion()) {
        await this.repo.actualizar(Number(this.id() ?? 0), datos);
        // Sin cambios pendientes: el guard de salida no debe preguntar tras guardar.
        this.form.markAsPristine();
        await this.router.navigate(['/tabs/mas/equipos', this.id() ?? ''], { replaceUrl: true });
      } else {
        const creado = await this.repo.crear({
          ...datos,
          nombre: datos.nombre ?? '',
          tipo,
          tipoFutbol,
        });
        this.form.markAsPristine();
        await this.router.navigate(['/tabs/mas/equipos', creado.id], { replaceUrl: true });
      }

      await this.feedback.exito(this.textos.equipos.guardado);
    } catch {
      await this.feedback.error(this.textos.equipos.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }
}
