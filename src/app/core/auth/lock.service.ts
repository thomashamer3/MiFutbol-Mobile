import { Injectable, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';

import { PerfilRepository } from '../db/repositories/perfil.repository';
import { esPasswordValida, PasswordService } from '../crypto/password.service';

const CLAVE_ACTIVIDAD = 'ultima_actividad';
const BLOQUEO_MS = 5 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class LockService {
  private readonly perfiles = inject(PerfilRepository);
  private readonly passwords = inject(PasswordService);

  readonly configurada = signal(false);
  readonly desbloqueado = signal(false);
  readonly intentos = signal(0);
  readonly bloqueadoHasta = signal<number | null>(null);

  private inicializacion: Promise<void> | null = null;
  private ultimaPausa = 0;

  inicializar(): Promise<void> {
    this.inicializacion ??= this.cargar();
    return this.inicializacion;
  }

  async configurar(password: string): Promise<void> {
    if (!esPasswordValida(password)) {
      throw new Error('La contraseña debe tener al menos 8 caracteres o un PIN de 6 dígitos.');
    }

    await this.perfiles.guardar({});
    const { salt, hash } = await this.passwords.crearHash(password);
    await this.perfiles.guardarPassword(salt, hash);
    this.configurada.set(true);
    this.desbloqueado.set(true);
    this.reiniciarIntentos();
  }

  async cambiarPassword(actual: string, nueva: string): Promise<void> {
    const perfil = await this.perfiles.obtener();
    if (perfil?.passwordHash) {
      const coincide = await this.passwords.verificar(
        actual,
        perfil.passwordSalt,
        perfil.passwordHash,
      );
      if (!coincide) {
        throw new Error('La contraseña actual no es correcta.');
      }
    }
    await this.configurar(nueva);
  }

  async quitarPassword(actual: string): Promise<void> {
    const perfil = await this.perfiles.obtener();
    if (!perfil?.passwordHash) {
      return;
    }
    const coincide = await this.passwords.verificar(
      actual,
      perfil.passwordSalt,
      perfil.passwordHash,
    );
    if (!coincide) {
      throw new Error('La contraseña actual no es correcta.');
    }
    await this.perfiles.borrarPassword();
    this.configurada.set(false);
    this.desbloqueado.set(true);
    this.reiniciarIntentos();
  }

  async desbloquear(password: string): Promise<boolean> {
    if (!this.configurada()) {
      this.desbloqueado.set(true);
      return true;
    }

    if (!this.puedeIntentar()) {
      return false;
    }

    const perfil = await this.perfiles.obtener();
    if (!perfil?.passwordHash) {
      this.desbloqueado.set(true);
      return true;
    }

    const coincide = await this.passwords.verificar(
      password,
      perfil.passwordSalt,
      perfil.passwordHash,
    );
    if (!coincide) {
      this.registrarFallo();
      return false;
    }

    this.desbloqueado.set(true);
    this.reiniciarIntentos();
    await this.guardarActividad();
    return true;
  }

  bloquear(): void {
    if (this.configurada()) {
      this.desbloqueado.set(false);
    }
  }

  puedeIntentar(): boolean {
    const hasta = this.bloqueadoHasta();
    return hasta === null || Date.now() >= hasta;
  }

  segundosDeEspera(): number {
    const hasta = this.bloqueadoHasta();
    if (hasta === null) {
      return 0;
    }
    return Math.max(0, Math.ceil((hasta - Date.now()) / 1000));
  }

  async marcarActividad(): Promise<void> {
    await this.guardarActividad();
  }

  private async cargar(): Promise<void> {
    // Si la base de datos todavía no está lista, el arranque no debe romperse:
    // la app entra desbloqueada y el usuario ve el aviso de error de la DB.
    const configurada = await this.perfiles
      .obtener()
      .then((perfil) => Boolean(perfil?.passwordHash))
      .catch(() => false);
    this.configurada.set(configurada);
    this.desbloqueado.set(!configurada);

    const { value } = await Preferences.get({ key: CLAVE_ACTIVIDAD }).catch(() => ({
      value: null,
    }));
    this.ultimaPausa = value ? Number(value) : 0;

    try {
      void App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          this.ultimaPausa = Date.now();
          void this.guardarActividad();
          return;
        }
        if (
          this.configurada() &&
          this.ultimaPausa > 0 &&
          Date.now() - this.ultimaPausa >= BLOQUEO_MS
        ) {
          this.bloquear();
        }
      });
    } catch {
      // El plugin App puede no estar disponible en algunos entornos (web/tests).
    }
  }

  private registrarFallo(): void {
    const intentos = this.intentos() + 1;
    this.intentos.set(intentos);
    if (intentos >= 3) {
      const espera = Math.min(300_000, 30_000 * 2 ** (intentos - 3));
      this.bloqueadoHasta.set(Date.now() + espera);
    }
  }

  private reiniciarIntentos(): void {
    this.intentos.set(0);
    this.bloqueadoHasta.set(null);
  }

  private async guardarActividad(): Promise<void> {
    await Preferences.set({ key: CLAVE_ACTIVIDAD, value: String(Date.now()) }).catch(
      () => undefined,
    );
  }
}
