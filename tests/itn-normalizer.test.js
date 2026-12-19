import { describe, it, expect } from 'vitest';
import { normalizeNumbersInText } from '../backend/services/itn-normalizer.js';

describe('Inverse Text Normalization (ITN) for Medical Speech', () => {
  it('converts basic numbers in Uzbek', () => {
    expect(normalizeNumbersInText('bemor yoshi o\'ttiz olti yoshda')).toBe('bemor yoshi 36 yoshda');
    expect(normalizeNumbersInText('jigar bir yuz qirq besh millimetr')).toBe('jigar 145 millimetr');
    expect(normalizeNumbersInText('chap bo\'lagi ellik sakkiz millimetr')).toBe('chap bo\'lagi 58 millimetr');
  });

  it('converts multi-dimensional sizes (XxY)', () => {
    expect(normalizeNumbersInText('o\'lchami yigirma to\'rt ga o\'n besh millimetr')).toBe('o\'lchami 24x15 millimetr');
    expect(normalizeNumbersInText('размеры двадцать четыре на пятнадцать миллиметров')).toBe('размеры 24x15 миллиметров');
  });

  it('converts blood pressure (X/Y)', () => {
    expect(normalizeNumbersInText('bosimi bir yuz yigirma ga sakson')).toBe('bosimi 120/80');
    expect(normalizeNumbersInText('давление сто сорок на девяносто')).toBe('давление 140/90');
  });

  it('converts decimal numbers (e.g. body temp, wall thickness)', () => {
    expect(normalizeNumbersInText('harorati o\'ttiz yetti butun olti daraja')).toBe('harorati 37.6 daraja');
    expect(normalizeNumbersInText('devori ikki butun besh millimetr')).toBe('devori 2.5 millimetr');
    expect(normalizeNumbersInText('толщина тридцать семь и пять')).toBe('толщина 37.5');
  });

  it('converts thousands and prices', () => {
    expect(normalizeNumbersInText('to\'lov sakson ming so\'m')).toBe('to\'lov 80000 so\'m');
    expect(normalizeNumbersInText('bir yuz ellik ming')).toBe('150000');
  });

  it('converts years spoken with ordinal suffix (birth year)', () => {
    expect(normalizeNumbersInText("tug'ilgan yilim ming to'qqiz yuz to'qson ikkinchi yil")).toBe("tug'ilgan yilim 1992 yil");
    expect(normalizeNumbersInText("ming to'qqiz yuz sakson beshinchi yilda tug'ilganman")).toBe("1985 yilda tug'ilganman");
    expect(normalizeNumbersInText("ming to'qqiz yuz yetmish sakkizinchi yil")).toBe('1978 yil');
    expect(normalizeNumbersInText('ikki ming birinchi yil')).toBe('2001 yil');
    expect(normalizeNumbersInText("ming to'qqiz yuz oltmishinchi yil")).toBe('1960 yil');
  });

  it('keeps ordinals that are not years as text', () => {
    expect(normalizeNumbersInText('ikkinchi bosqich')).toBe('ikkinchi bosqich');
    expect(normalizeNumbersInText('birinchi marta')).toBe('birinchi marta');
  });

  it('joins phone numbers spoken in chunks', () => {
    expect(normalizeNumbersInText('telefon raqamim 90 123 45 67.')).toBe('telefon raqamim 901234567.');
    expect(normalizeNumbersInText('nomerim 8, 8, 4, 5, 6, 1, 2, 3. 0. denov tumanidan')).toBe('nomerim 884561230. denov tumanidan');
    expect(normalizeNumbersInText('raqamim 977 100 836, ginekologga')).toBe('raqamim 977100836, ginekologga');
    expect(normalizeNumbersInText('telefon 998 90 123 45 67')).toBe('telefon 998901234567');
  });

  it('does not join measurements, dates or partial numbers', () => {
    expect(normalizeNumbersInText('qon bosimi 130/85, puls 92, harorat 37.8')).toBe('qon bosimi 130/85, puls 92, harorat 37.8');
    expect(normalizeNumbersInText('o\'lchami 24x15, 2 kundan beri')).toBe('o\'lchami 24x15, 2 kundan beri');
    expect(normalizeNumbersInText('raqami 93 555 21')).toBe('raqami 93 555 21');
  });

  it('leaves already numeric text unchanged', () => {
    expect(normalizeNumbersInText('Jigar 145 mm, devori 2.5 mm')).toBe('Jigar 145 mm, devori 2.5 mm');
  });
});
