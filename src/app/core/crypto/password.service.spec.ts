import { describe, expect, it } from 'vitest';

import { esPasswordValida, PasswordService } from './password.service';

describe('PasswordService', () => {
  it('valida la longitud de la contrasena o PIN', () => {
    expect(esPasswordValida('123456')).toBe(true);
    expect(esPasswordValida('clave-segura')).toBe(true);
    expect(esPasswordValida('12345')).toBe(false);
    expect(esPasswordValida('corta')).toBe(false);
  });

  it('genera un hash con salt y verifica la contrasena', async () => {
    if (!globalThis.crypto?.subtle) {
      return;
    }

    const service = new PasswordService();
    const hash = await service.crearHash('clave-segura-2026');

    expect(hash.salt).not.toBe('');
    expect(hash.hash).not.toBe('');
    expect(hash.salt).not.toBe(hash.hash);
    expect(await service.verificar('clave-segura-2026', hash.salt, hash.hash)).toBe(true);
    expect(await service.verificar('otra-clave', hash.salt, hash.hash)).toBe(false);
  });
});
