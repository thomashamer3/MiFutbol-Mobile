import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonInput, IonNote } from '@ionic/angular';

import { LockService } from '../../core/auth/lock.service';
import { TEXTOS } from '../../core/i18n/textos';
import { marcarArranqueListo } from '../../core/platform/boot';

@Component({
  selector: 'app-lock',
  templateUrl: 'lock.page.html',
  styleUrls: ['lock.page.scss'],
  imports: [IonContent, IonButton, IonInput, IonNote, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LockPage implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly lock = inject(LockService);
  private readonly router = inject(Router);

  readonly textos = TEXTOS;
  readonly configurada = this.lock.configurada;
  readonly desbloqueado = this.lock.desbloqueado;
  readonly intentos = this.lock.intentos;
  readonly segundos = signal(0);
  readonly error = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    password: ['', [Validators.required]],
  });

  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.timer = setInterval(() => this.actualizarEspera(), 1000);
  }

  ngOnDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  ionViewWillEnter(): void {
    void this.lock.inicializar();
    this.actualizarEspera();
  }

  ionViewDidEnter(): void {
    marcarArranqueListo();
  }

  async entrar(): Promise<void> {
    if (!this.configurada() || this.desbloqueado()) {
      await this.router.navigateByUrl('/tabs/inicio', { replaceUrl: true });
      return;
    }

    this.error.set(null);
    this.actualizarEspera();
    if (!this.lock.puedeIntentar()) {
      return;
    }

    const password = this.form.controls.password.value;
    const correcta = await this.lock.desbloquear(password);
    if (correcta) {
      await this.router.navigateByUrl('/tabs/inicio', { replaceUrl: true });
      return;
    }

    this.form.controls.password.reset();
    this.error.set(this.textos.lock.error);
    this.actualizarEspera();
  }

  private actualizarEspera(): void {
    this.segundos.set(this.lock.segundosDeEspera());
  }
}
