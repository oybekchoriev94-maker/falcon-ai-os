import { describe, it, expect } from 'vitest';
import { normalizeNumbersInText } from '../backend/services/itn-normalizer.js';

describe('UZI AI-Fill Speech Number Processing', () => {
  it('correctly parses spoken Uzbek numbers into digits', () => {
    const rawSpeech = "Jigar o'ng bo'lagi bir yuz qirq besh millimetr, chap bo'lagi ellik sakkiz millimetr, o't pufagi oltmish besh ga yigirma besh millimetr, devori ikki butun besh millimetr. Xulosa: Gepatomegaliya va surunkali xolesistit.";
    const normalized = normalizeNumbersInText(rawSpeech);

    expect(normalized).toContain('145 millimetr');
    expect(normalized).toContain('58 millimetr');
    expect(normalized).toContain('65x25 millimetr');
    expect(normalized).toContain('2.5 millimetr');
  });

  it('correctly parses spoken Russian numbers into digits', () => {
    const rawSpeech = "Печень правая доля сто сорок пять миллиметров, толщина стенки два с половиной миллиметра, размеры желчного шестьдесят на тридцать.";
    const normalized = normalizeNumbersInText(rawSpeech);

    expect(normalized).toContain('145');
  });

  it('handles pregnancy screening measurements', () => {
    const rawSpeech = "BPR ellik to'rt millimetr, KTR o'n sakkiz millimetr, homiladorlik sakkiz hafta, yurak urishi bir yuz qirq to'rt.";
    const normalized = normalizeNumbersInText(rawSpeech);

    expect(normalized).toContain('54 millimetr');
    expect(normalized).toContain('18 millimetr');
    expect(normalized).toContain('8 hafta');
    expect(normalized).toContain('144');
  });
});
