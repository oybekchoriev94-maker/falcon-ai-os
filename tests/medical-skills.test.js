import { describe, it, expect } from 'vitest';
import { MEDICAL_SKILLS, resolveSpecialization } from '../ai/protocols/medical-skills.js';

describe('resolveSpecialization — erkin yozilgan yo\'nalish nomlari', () => {
  it.each([
    ['Akusher-ginekolog', 'akusher_ginekolog'],
    ['akusher ginekolog', 'akusher_ginekolog'],
    ['Гинеколог', 'ginekolog'],
    ['Уролог', 'urolog'],
    ['Reproduktolog', 'reproduktolog'],
    ['xirurg', 'xirurg'],
  ])('%s -> %s', (input, expected) => {
    expect(resolveSpecialization(input)).toBe(expected);
  });

  it('noma\'lum yoki bo\'sh qiymat null qaytaradi', () => {
    expect(resolveSpecialization('xyz')).toBeNull();
    expect(resolveSpecialization('')).toBeNull();
    expect(resolveSpecialization(null)).toBeNull();
  });
});

describe('akusher_ginekolog shabloni', () => {
  const s = MEDICAL_SKILLS.akusher_ginekolog;
  it('anamnez maydonlari (LMP, G/P, hayz sikli) bor', () => {
    const keys = s.fields.map((f) => f.key);
    for (const k of ['complaints', 'anamnesis', 'lmp', 'cycle', 'obstetric_history', 'pregnancy_weeks', 'allergy']) {
      expect(keys).toContain(k);
    }
  });
  it('prompt o\'ylab topmaslikni talab qiladi', () => {
    expect(s.systemPrompt).toMatch(/O'YLAB TOPMANG/);
  });
});
