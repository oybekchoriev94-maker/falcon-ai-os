import { describe, it, expect } from 'vitest';
import { parseSection, sanitizeSection, confirmError, publicFields } from '../ai/protocols/form003-fields.js';
import { FORM096_FIELDS } from '../ai/protocols/form096-fields.js';
import { SECTIONS } from '../ai/protocols/form003-sections.js';
import { generateForm096Pdf } from '../backend/services/form096Generator.js';

describe("096 tug'ruq kartasi", () => {
  it('maydon kalitlari takrorlanmaydi va ekranga guruhi bilan boradi', () => {
    expect(new Set(FORM096_FIELDS.map((f) => f.key)).size).toBe(FORM096_FIELDS.length);
    expect(publicFields('birth')).toHaveLength(FORM096_FIELDS.length);
    expect(publicFields('birth')[0].group).toBe("Umumiy ma'lumot");
    expect(SECTIONS.find((s) => s.key === 'birth')?.voice).toBe(true);
  });

  it("diktant maydon nomi bo'yicha so'zma-so'z taqsimlanadi", () => {
    const d = parseSection('birth', "Qon guruhi ikkinchi. Qorin aylanasi 96. Birinchi bolaning vazni 3200.");
    expect(d.blood_group).toBe('ikkinchi');
    expect(d.abdomen_girth).toBe('96');
    expect(d.baby1_weight).toBe('3200');
    expect(d.weight).toBe('');
  });

  it("bo'sh qoralama tasdiqlanmaydi", () => {
    expect(confirmError('birth', sanitizeSection('birth', {}))).toMatch(/bo'sh/);
  });

  it("bo'sh va to'ldirilgan PDF yaratiladi", async () => {
    const empty = await generateForm096Pdf({});
    const full = await generateForm096Pdf({ tenant: { name: 'Sinov' }, data: { blood_group: 'II' }, confirmedBy: 'Doktor' });
    expect(empty.subarray(0, 4).toString()).toBe('%PDF');
    expect(full.length).toBeGreaterThan(1000);
  });
});
