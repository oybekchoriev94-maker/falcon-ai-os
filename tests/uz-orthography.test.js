import { describe, it, expect } from 'vitest';
import { normalizeUzbekOrthography as N } from '../ai/core/uz-orthography.js';

describe('normalizeUzbekOrthography', () => {
  it.each([
    ['Alişer şifokor yozilmoqçiman', 'Alisher shifokor yozilmoqchiman'],
    ['Tursunpölatov doktorga', "Tursunpo'latov doktorga"],
    ['gözal', "go'zal"],
    ['Oʻzbekiston gʻalla', "O'zbekiston g'alla"],
    ['Şerobod tumani', 'Sherobod tumani'],
  ])('%s -> %s', (a, b) => expect(N(a)).toBe(b));

  it('standart matnga tegmaydi', () => {
    const s = "Qon bosimi 128/80, harorat 36.6, o'ng buyrak, g'alati shikoyat";
    expect(N(s)).toBe(s);
  });
  it('bo\'sh/null xavfsiz', () => {
    expect(N('')).toBe('');
    expect(N(null)).toBe('');
  });
});
