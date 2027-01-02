import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { examName, findExam } from '../backend/services/aziza-exams.js';

// Klinikaning barcha tekshiruvlari: har biri bemor so'raydigan gap bilan
const rows = JSON.parse(readFileSync(new URL('./aziza-catalog.json', import.meta.url)));
const services = rows.map((r, i) => ({ ...r, id: String(i), is_consultation: false }));

describe('Aziza hamma tekshiruvni taniydi', () => {
  it.each(rows.map((r) => [r.said, r.name]))('%s → %s', (said, name) => {
    const got = findExam(said, services);
    expect(got?.list.map((s) => examName(s.name))).toEqual([examName(name)]);
  });
});

// Serverda sun'iy ovozdan tinyasr aynan shunday eshitgan (2027-01-02)
describe('buzib eshitilgan so\'zlar', () => {
  it.each([
    ['Yelka rangini.', "yelka bo'g'imi rentgeni"], ['Son chanoq renchini.', "son-chanoq bo'g'imi rentgeni"],
    ['Progestrani tahlili.', 'progesteron gormoni'], ['Fillinogen tahlili tana.', 'fibrinogen'],
    ['Protromin vaqti.', 'protrombin vaqti'], ['Revatoid faktor', 'revmatoid faktor'], ['Elektron forez kerak.', 'elektroforez'],
    ['Stulografiya kerak.', 'fistulografiya'], ['Taksoplazma tahlili.', 'toksoplazma tahlili'],
    ['EKGga tushirmoqchiman.', 'EKG'], ['Umrov suyagi rentgen.', "o'mrov suyagi rentgeni"], ['Miks nurografiya.', 'miksion urografiya'], ['Oy va tahlili.', 'OIV tahlili'],
  ])('%s → %s', (heard, say) => expect(findExam(heard, services)?.list.map((s) => examName(s.name))).toEqual([say]));
  it('begona gapdan xizmat yasalmaydi', () => {
    for (const t of ['Assalomu alaykum', 'Karimov Sherzod', "Ha, to'g'ri", 'dushanba kuni soat sakkizda', 'Ertaga ishlaysizlarmi?', 'rahmat kattakon', 'Menga operator kerak', 'Ayolimni oʻziga yozdirmoqchi edim']) {
      expect(findExam(t, services), t).toBeNull();
    }
  });
});
