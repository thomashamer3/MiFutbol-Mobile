import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Geolocation } from '@capacitor/geolocation';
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

import { CanchaRepository } from '../../core/db/repositories/cancha.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { aCentavos, aPesos } from '../../core/utils/dinero';
import { horaAMinutos, minutosAHora } from '../../core/utils/horarios';
import { CambiosCancha } from '../../shared/models/entidades';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-cancha-form',
  templateUrl: 'cancha-form.page.html',
  styleUrls: ['cancha-form.page.scss'],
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
export class CanchaFormPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(CanchaRepository);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input<string | undefined>('');
  /** `?volver=/tabs/...`: a dónde regresar al guardar (p. ej. el formulario de partido). */
  readonly volver = input<string | undefined>();
  readonly textos = TEXTOS;
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly ubicacionCargando = signal(false);
  readonly latitud = signal<number | null>(null);
  readonly longitud = signal<number | null>(null);
  readonly esEdicion = computed(() => (this.id()?.length ?? 0) > 0);

  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    direccion: [''],
    localidad: [''],
    telefono: [''],
    tipoCancha: [''],
    superficie: [''],
    techadaEstado: ['NO SE'],
    cantidadCanchas: [1, [Validators.min(1)]],
    precioDia: [0, [Validators.min(0)]],
    precioNoche: [0, [Validators.min(0)]],
    horarioApertura: [''],
    horarioCierre: [''],
    tieneIluminacion: [false],
    tieneVestuarios: [false],
    tieneDuchas: [false],
    tieneBuffet: [false],
    tieneEstacionamiento: [false],
    tieneGrabacion: [false],
    descripcion: [''],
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
      const cancha = await this.repo.obtener(Number(this.id() ?? 0));
      if (!cancha) {
        await this.feedback.error(this.textos.canchas.noEncontrada);
        await this.router.navigateByUrl('/tabs/mas/canchas', { replaceUrl: true });
        return;
      }

      this.form.patchValue({
        nombre: cancha.nombre,
        direccion: cancha.direccion,
        localidad: cancha.localidad,
        telefono: cancha.telefono,
        tipoCancha: cancha.tipoCancha,
        superficie: cancha.superficie,
        techadaEstado: cancha.techadaEstado,
        cantidadCanchas: cancha.cantidadCanchas,
        precioDia: aPesos(cancha.precioHoraDiaCentavos),
        precioNoche: aPesos(cancha.precioHoraNocheCentavos),
        horarioApertura: minutosAHora(cancha.horarioAperturaMin),
        horarioCierre: minutosAHora(cancha.horarioCierreMin),
        tieneIluminacion: cancha.tieneIluminacion,
        tieneVestuarios: cancha.tieneVestuarios,
        tieneDuchas: cancha.tieneDuchas,
        tieneBuffet: cancha.tieneBuffet,
        tieneEstacionamiento: cancha.tieneEstacionamiento,
        tieneGrabacion: cancha.tieneGrabacion,
        descripcion: cancha.descripcion,
        activa: cancha.activa,
      });
      this.latitud.set(cancha.latitud);
      this.longitud.set(cancha.longitud);
    } catch {
      await this.feedback.error(this.textos.canchas.errorCargar);
    } finally {
      this.cargando.set(false);
    }
  }

  async usarUbicacion(): Promise<void> {
    if (this.ubicacionCargando()) {
      return;
    }

    this.ubicacionCargando.set(true);
    try {
      await Geolocation.checkPermissions()
        .then(async (permisos) => {
          if (permisos.location !== 'granted') {
            await Geolocation.requestPermissions();
          }
        })
        .catch(() => undefined);
      const posicion = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 10_000,
      });
      this.latitud.set(posicion.coords.latitude);
      this.longitud.set(posicion.coords.longitude);
      this.form.markAsDirty();
      await this.feedback.exito(this.textos.canchas.ubicacionObtenida);
    } catch {
      await this.feedback.error(this.textos.canchas.ubicacionError);
    } finally {
      this.ubicacionCargando.set(false);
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
      const datos: CambiosCancha = {
        nombre: valores.nombre.trim(),
        direccion: valores.direccion.trim(),
        localidad: valores.localidad.trim(),
        telefono: valores.telefono.trim(),
        tipoCancha: valores.tipoCancha,
        superficie: valores.superficie,
        techadaEstado: valores.techadaEstado,
        cantidadCanchas: Number(valores.cantidadCanchas) || 1,
        precioHoraDiaCentavos: aCentavos(valores.precioDia),
        precioHoraNocheCentavos: aCentavos(valores.precioNoche),
        horarioAperturaMin: horaAMinutos(valores.horarioApertura),
        horarioCierreMin: horaAMinutos(valores.horarioCierre),
        tieneIluminacion: valores.tieneIluminacion,
        tieneVestuarios: valores.tieneVestuarios,
        tieneDuchas: valores.tieneDuchas,
        tieneBuffet: valores.tieneBuffet,
        tieneEstacionamiento: valores.tieneEstacionamiento,
        tieneGrabacion: valores.tieneGrabacion,
        descripcion: valores.descripcion.trim(),
        activa: valores.activa,
        latitud: this.latitud(),
        longitud: this.longitud(),
      };

      let canchaId = Number(this.id() ?? 0);
      if (this.esEdicion()) {
        await this.repo.actualizar(canchaId, datos);
      } else {
        canchaId = (await this.repo.crear({ ...datos, nombre: datos.nombre ?? '' })).id;
      }
      // Sin cambios pendientes: el guard de salida no debe preguntar tras guardar.
      this.form.markAsPristine();

      await this.feedback.exito(this.textos.canchas.guardada);
      const volver = this.volver();
      if (volver?.startsWith('/tabs/')) {
        await this.router.navigateByUrl(volver, { replaceUrl: true });
      } else {
        await this.router.navigate(['/tabs/mas/canchas', canchaId], { replaceUrl: true });
      }
    } catch {
      await this.feedback.error(this.textos.canchas.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }
}
