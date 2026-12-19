import { describe, it, expect } from 'vitest';
import {
  nameSpoken, phoneSpoken, phoneFromTranscript, extractBirthDate, toLatin,
} from '../backend/services/voice-register-rules.js';

const NOW = new Date('2026-12-19T00:00:00Z');

describe('nameSpoken — gapda aytilmagan ism olinmaydi', () => {
  it("modelning namunadagi ismi (gapda yo'q) — bo'sh", () => {
    expect(nameSpoken('Alisher Berdiyev', "Bemor shikoyati. 2 kundan beri qorin og'rig'i. Harorat 37.8.")).toBe('');
  });
  it('aytilgan ism saqlanadi', () => {
    expect(nameSpoken('Dilnoza Rahimova', "Mening ismim Dilnoza Rahimova, tug'ilgan yilim 1992")).toBe('Dilnoza Rahimova');
  });
  it("faqat aytilgan so'zlar qoladi", () => {
    expect(nameSpoken('Jasur Karimov', 'Ismim Jasur, telefonim 935552119')).toBe('Jasur');
  });
  it("apostrofli ism ('O'ktam') mos keladi", () => {
    expect(nameSpoken("O'ktam Yo'ldoshev", "Ismim O‘ktam Yo‘ldoshev")).toBe("O'ktam Yo'ldoshev");
  });
  it('ruscha diktantda lotincha yozilgan ism mos keladi', () => {
    expect(nameSpoken('Gulnora Karimova', 'Пациентка Гульнора Каримова, 1985 года рождения')).toBe('Gulnora Karimova');
    expect(nameSpoken('Aziza Rahimova', 'Пациентка Гульнора Каримова')).toBe('');
  });
  it("bo'sh kirish", () => { expect(nameSpoken('', 'abc')).toBe(''); });
});

describe('phoneSpoken / phoneFromTranscript', () => {
  it("transkriptda yo'q telefon (namuna) rad etiladi", () => {
    expect(phoneSpoken('901234567', 'Harorat 37.8. Qon bosimi 130 ga 85. Puls 92.')).toBe('');
  });
  it('ketma-ket aytilgan raqam qabul qilinadi', () => {
    expect(phoneSpoken('935552119', 'Telefonim 935552119')).toBe('935552119');
  });
  it("bo'shliq bilan aytilgan raqam qabul qilinadi", () => {
    expect(phoneSpoken('901234567', 'telefon 90 123 45 67')).toBe('901234567');
  });
  it("so'z bilan aytilgan raqam qoida bilan tasdiqlansa qabul qilinadi", () => {
    const t = "telefon raqamim to'qson, yuz yigirma uch, qirq besh, oltmish yetti";
    expect(phoneFromTranscript(t)).toBe('901234567');
  });
  it('bosim/puls raqamlari telefon bo\'lib qolmaydi', () => {
    expect(phoneFromTranscript('Qon bosimi 130 ga 85, puls 92, harorat 37 8')).toBe('');
  });
  it("to'liq bo'lmagan (7+ raqam) raqam operator kodi bilan boshlansa qaytadi", () => {
    expect(phoneFromTranscript('telefon 95 321 72')).toBe('9532172');
  });
  it('+998 va chiziqchali raqam', () => {
    expect(phoneFromTranscript('raqamim +998 90 123-45-67')).toBe('901234567');
  });
});

describe("extractBirthDate — tug'ilgan yil", () => {
  it("'tug'ilgan yilim 1992 yil'", () => {
    const b = extractBirthDate("Mening ismim Dilnoza, tug'ilgan yilim 1992-yil. Telefon 901234567.", NOW);
    expect(b).toMatchObject({ year: 1992, date: '1992-01-01', precise: false, certain: true });
  });
  it("'1985 yilda tug'ilganman'", () => {
    expect(extractBirthDate("1985-yilda tug'ilganman. Telefonim 935552119", NOW).year).toBe(1985);
  });
  it('to\'liq sana kun aniqligi bilan', () => {
    expect(extractBirthDate("tug'ilgan sanam 12.05.1992", NOW)).toMatchObject({ date: '1992-05-12', precise: true });
  });
  it("kalitsiz faqat '1990 yil' — ishonchsiz deb belgilanadi", () => {
    expect(extractBirthDate('Ismim Aziza, 1990 yil, telefon 901234567', NOW)).toMatchObject({ year: 1990, certain: false });
  });
  it("kalitsiz va 'yil'siz raqam yil deb olinmaydi (doza, telefon)", () => {
    expect(extractBirthDate('Dori 2000 mg, telefon 901992012', NOW)).toBeNull();
  });
  it('kelajak yil rad etiladi', () => {
    expect(extractBirthDate("tug'ilgan yilim 2031", NOW)).toBeNull();
  });
  it("ikkita kalitsiz yil — taxmin qilinmaydi", () => {
    expect(extractBirthDate('2020 yil operatsiya, 2024 yil kontrol', NOW)).toBeNull();
  });
  it("ruscha: 'родилась в 1988 году'", () => {
    expect(extractBirthDate('Пациентка родилась в 1988 году', NOW)?.year).toBe(1988);
  });
  it("bo'sh matn", () => { expect(extractBirthDate('', NOW)).toBeNull(); });
});

describe('toLatin', () => {
  it("kirillni lotinga o'giradi", () => { expect(toLatin('Каримова')).toBe('karimova'); });
});
