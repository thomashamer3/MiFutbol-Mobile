import { describe, expect, it } from 'vitest';

import { nuevoUuid } from './ids';

describe('nuevoUuid', () => {
  it('genera identificadores unicos con formato uuid v4', () => {
    const primero = nuevoUuid();
    const segundo = nuevoUuid();

    expect(primero).not.toBe(segundo);
    expect(primero).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
