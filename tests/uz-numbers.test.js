import { describe, it, expect } from 'vitest';
import { normalizeUzbekNumbers as n } from '../ai/core/uz-numbers.js';

describe('normalizeUzbekNumbers', () => {
  it.each([
    ['yigirma oktyabr', '20 oktyabr'],
    ['sikl yigirma sakkiz kun', 'sikl 28 kun'],
    ['qirq besh kunlik kechikish', '45 kunlik kechikish'],
    ['bir yuz yigirma sakkiz', '128'],
    ["o'ttiz yetti nuqta besh", '37.5'],
    ["to'rt yuz ellik mg", '450 mg'],
    ['ikki ming yigirma olti', '2026'],
    ["O'n ikki", '12'],
  ])('%s -> %s', (i, o) => expect(n(i)).toBe(o));

  it('qon bosimini 128/80 ko\'rinishiga keltiradi', () => {
    expect(n('Qon bosimi bir yuz yigirma sakkizga seksen')).toBe('Qon bosimi 128/80');
    expect(n('bosim bir yuz yigirma sakson')).toBe('bosim 120/80');
  });

  it('tinish belgilarini saqlaydi', () => {
    expect(n('Sikl yigirma sakkiz kun, muntazam.')).toBe('Sikl 28 kun, muntazam.');
    expect(n('oxirgi hayz yigirma.')).toBe('oxirgi hayz 20.');
  });

  it('son bo\'lmagan matnga tegmaydi', () => {
    expect(n('Allergiya yo\'q, shikoyat yo\'q')).toBe("Allergiya yo'q, shikoyat yo'q");
    expect(n('')).toBe('');
    expect(n(null)).toBe(null);
  });
});

describe('qo\'shimchali sonlar va "birlik"', () => {
  it('qirqqa / ellikka (k, q dan keyingi -qa/-ka)', () => {
    expect(n("qon bosimi bir yuz qirqqa to'qson")).toBe('qon bosimi 140/90');
    expect(n('bosim ikki yuz ellikka yetmish')).toBe('bosim 250/70');
  });
  it('"birlik" son emas', () => {
    expect(n("ovitrel o'n ming birlik")).toBe('ovitrel 10000 birlik');
  });
});
