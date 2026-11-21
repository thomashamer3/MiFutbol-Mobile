import { Injectable } from '@angular/core';

export interface HashPassword {
  salt: string;
  hash: string;
}

export const ITERACIONES_PBKDF2 = 210_000;
export const LONGITUD_CLAVE_BYTES = 32;
export const LONGITUD_SALT_BYTES = 16;

export function esPasswordValida(password: string): boolean {
  const valor = password.trim();
  return valor.length >= 8 || /^\d{6,}$/.test(valor);
}

@Injectable({ providedIn: 'root' })
export class PasswordService {
  async crearHash(password: string): Promise<HashPassword> {
    const salt = new Uint8Array(LONGITUD_SALT_BYTES);
    crypto.getRandomValues(salt);
    const hash = await this.derivar(password, salt);
    return {
      salt: this.aBase64(salt),
      hash: this.aBase64(new Uint8Array(hash)),
    };
  }

  async verificar(password: string, saltBase64: string, hashBase64: string): Promise<boolean> {
    if (!saltBase64 || !hashBase64) {
      return false;
    }
    const salt = this.desdeBase64(saltBase64);
    const esperado = this.desdeBase64(hashBase64);
    const calculado = new Uint8Array(await this.derivar(password, salt));
    return this.compararTiempoConstante(calculado, esperado);
  }

  private async derivar(password: string, salt: Uint8Array): Promise<ArrayBuffer> {
    const material = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    return crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations: ITERACIONES_PBKDF2,
        hash: 'SHA-256',
      },
      material,
      LONGITUD_CLAVE_BYTES * 8,
    );
  }

  private aBase64(bytes: Uint8Array): string {
    return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  }

  private desdeBase64(valor: string): Uint8Array {
    const binario = atob(valor);
    return Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0));
  }

  private compararTiempoConstante(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) {
      return false;
    }
    let diferencia = 0;
    for (let indice = 0; indice < a.length; indice += 1) {
      diferencia |= a[indice] ^ b[indice];
    }
    return diferencia === 0;
  }
}
