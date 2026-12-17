import { describe, it, expect } from 'vitest';
import { normalizeUzbekNumbers as N } from '../ai/core/uz-numbers.js';
import { extractBP, extractLMP, extractGestWeeks, applyExact } from '../ai/core/clinical-extract.js';

const today = new Date(Date.UTC(2026, 11, 17));

describe('extractBP', () => {
  it.each([
    ['Qon bosimi bir yuz yigirma sakkizga seksen', '128/80'],
    ['bosim bir yuz oltmish ga yuz', '160/100'],
    ['bosim bir yuz yigirma ga yetmish besh', '120/75'],
    ['bosim 110/70, allergiya yo\'q', '110/70'],
  ])('%s -> %s', (s, e) => expect(extractBP(N(s))).toBe(e));
  it('mantiqsiz yoki yo\'q bo\'lsa null', () => {
    expect(extractBP('bosim 80 ga 120')).toBeNull();
    expect(extractBP('harorat 38.5')).toBeNull();
  });
});

describe('extractLMP', () => {
  it.each([
    ['so\'nggi hayz yigirma oktyabr', '2026-10-20'],
    ['hayz o\'n beshinchi noyabr', '2026-11-15'],
    ['hayz oxirgi marta o\'n sakkizinchi aprel', '2026-04-18'],
    ['Hayz uchinchi dekabr', '2026-12-03'],
    ['hayz 12.09.2025', '2025-09-12'],
  ])('%s -> %s', (s, e) => expect(extractLMP(N(s), today)).toBe(e));
  it('kelajakdagi sana o\'tgan yilga olinadi', () => {
    expect(extractLMP('hayz 20 dekabr', today)).toBe('2025-12-20');
  });
  it('sana yo\'q yoki noto\'g\'ri bo\'lsa null', () => {
    expect(extractLMP('hayz muntazam', today)).toBeNull();
    expect(extractLMP('hayz 31 noyabr', today)).toBeNull();
  });
});

describe('extractGestWeeks', () => {
  it.each([
    ['homiladorlik o\'n ikki hafta', 12],
    ['Homiladorlik o\'ttiz to\'rt hafta, bosim', 34],
    ['yigirma sakkiz haftalik homilador', 28],
  ])('%s -> %s', (s, e) => expect(extractGestWeeks(N(s))).toBe(e));
  it('hafta aytilmasa null', () => expect(extractGestWeeks('homilador emas')).toBeNull());
});

describe('applyExact', () => {
  it('model xatosini qoida qiymati bilan almashtiradi', () => {
    const r = applyExact({ bp: '195/85', lmp: '2026-10-30', pregnancy_weeks: '4', diagnosis: 'x' },
      N('bosim bir yuz oltmish ga yuz, hayz yigirma oktyabr, homiladorlik o\'ttiz to\'rt hafta'), today);
    expect(r.fields).toMatchObject({ bp: '160/100', lmp: '2026-10-20', pregnancy_weeks: '34', diagnosis: 'x' });
    expect(r.verified).toEqual(['bp', 'lmp', 'pregnancy_weeks']);
  });
  it('matnda yo\'q qiymatni (to\'qilgan) bo\'shatadi', () => {
    const r = applyExact({ bp: '120/80', lmp: '2026-01-01' }, 'shikoyat yo\'q', today);
    expect(r.fields).toEqual({ bp: '', lmp: '' });
    expect(r.cleared).toEqual(['bp', 'lmp']);
  });
  it('shablonda bo\'lmagan kalitga tegmaydi', () => {
    expect(applyExact({ diagnosis: 'a' }, 'bosim 120/80', today).fields).toEqual({ diagnosis: 'a' });
  });
});
