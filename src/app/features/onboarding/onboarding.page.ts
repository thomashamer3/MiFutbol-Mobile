import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonInput, IonNote } from '@ionic/angular';

import { PerfilRepository } from '../../core/db/repositories/perfil.repository';
import { TEXTOS } from '../../core/i18n/textos';
import { marcarArranqueListo } from '../../core/platform/boot';
import { SettingsService } from '../../core/settings/settings.service';
import { FeedbackService } from '../../shared/ui/feedback.service';

@Component({
  selector: 'app-onboarding',
  templateUrl: 'onboarding.page.html',
  styleUrls: ['onboarding.page.scss'],
  imports: [IonContent, IonButton, IonInput, IonNote, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingPage {
  private readonly fb = inject(FormBuilder);
  private readonly perfiles = inject(PerfilRepository);
  private readonly settings = inject(SettingsService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly textos = TEXTOS;
  readonly guardando = signal(false);

  readonly perfilForm = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
  });

  ionViewDidEnter(): void {
    marcarArranqueListo();
  }

  async comenzar(): Promise<void> {
    if (this.guardando()) {
      return;
    }

    if (this.perfilForm.invalid) {
      this.perfilForm.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    try {
      await this.perfiles.guardar({ nombre: this.perfilForm.controls.nombre.value.trim() });
      await this.settings.marcarOnboardingCompletado();
      await this.router.navigateByUrl('/tabs/inicio', { replaceUrl: true });
    } catch {
      await this.feedback.error(this.textos.onboarding.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }
}
