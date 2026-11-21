import { describe, expect, it } from 'vitest';

import { NumeroPipe } from './numero.pipe';

describe('NumeroPipe', () => {
  const pipe = new NumeroPipe();

  it('usa coma decimal y no rellena decimales', () => {
    expect(pipe.transform(2.66)).toBe('2,66');
    expect(pipe.transform(6.8, 1)).toBe('6,8');
    expect(pipe.transform(20)).toBe('20');
  });

  it('deja pasar textos no numéricos y vacíos', () => {
    expect(pipe.transform('—')).toBe('—');
    expect(pipe.transform(null)).toBe('');
  });
});
