import { describe, expect, it } from 'vitest';

import { ResultadoPartidoPipe } from './resultado-partido.pipe';

describe('ResultadoPartidoPipe', () => {
  const pipe = new ResultadoPartidoPipe();

  it('traduce los resultados del dominio', () => {
    expect(pipe.transform(1)).toBe('Victoria');
    expect(pipe.transform(2)).toBe('Empate');
    expect(pipe.transform(3)).toBe('Derrota');
  });

  it('usa "Sin definir" para valores vacios o desconocidos', () => {
    expect(pipe.transform(0)).toBe('Sin definir');
    expect(pipe.transform(null)).toBe('Sin definir');
    expect(pipe.transform(undefined)).toBe('Sin definir');
    expect(pipe.transform(9)).toBe('Sin definir');
  });
});
