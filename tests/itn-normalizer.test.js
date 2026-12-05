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

  it('leaves already numeric text unchanged', () => {
    expect(normalizeNumbersInText('Jigar 145 mm, devori 2.5 mm')).toBe('Jigar 145 mm, devori 2.5 mm');
  });
});
