import { describe, it, expect } from 'vitest';
import {
  cleanText, checkPhone, districtSpoken, dedupeDoctors, matchDoctorByName,
  matchDoctorBySpecialty, pickDoctor, rowForSpecialty,
} from '../backend/services/voice-register-rules.js';

const DOCS = [
  { id: '1', first_name: 'Akmal', last_name: 'Mirzayev', specialty: 'xirurg' },
  { id: '2', first_name: 'Akmal', last_name: 'Mirzayev', specialty: 'urolog' },
  { id: '3', first_name: 'Behruz', last_name: 'Tursunpulatov', specialty: 'xirurg' },
  { id: '4', first_name: 'Behruz', last_name: 'Tursunpulatov', specialty: 'urolog' },
  { id: '5', first_name: 'Islom', last_name: 'Tursunpulatov', specialty: 'reproduktolog' },
  { id: '6', first_name: 'Jamshid', last_name: "Tursunpo'latov", specialty: 'urolog' },
  { id: '7', first_name: 'Jamshid', last_name: "Tursunpo'latov", specialty: 'xirurg' },
  { id: '8', first_name: 'Xoltoji', last_name: 'Qurbonov', specialty: 'reproduktolog' },
  { id: '9', first_name: 'Zamira', last_name: 'Bobokulova', specialty: 'reproduktolog' },
];
const people = dedupeDoctors(DOCS);

describe('cleanText', () => {
  it.each(["bo'sh", "Yo'q", 'null', '-', '  '])('%s -> bo\'sh', (v) => expect(cleanText(v)).toBe(''));
  it('haqiqiy matnni saqlaydi', () => expect(cleanText('ertaga ertalab')).toBe('ertaga ertalab'));
});

describe('checkPhone', () => {
  it('to\'g\'ri 9 raqam', () => expect(checkPhone('911234567').phone).toBe('911234567'));
  it('998 prefiksi va bo\'shliqlar', () => expect(checkPhone('+998 91 123 45 67').phone).toBe('911234567'));
  it('7 raqam (STT nollarni tashlagan) rad etiladi', () => {
    const r = checkPhone('9532172');
    expect(r.phone).toBe('');
    expect(r.warning).toMatch(/7 ta raqam/);
  });
  it('noto\'g\'ri operator kodi rad etiladi', () => expect(checkPhone('551234567').phone).toBe(''));
  it('bo\'sh kirishda ogohlantirish yo\'q', () => expect(checkPhone('').warning).toBeNull());
});

describe('districtSpoken', () => {
  it('aytilgan tuman saqlanadi', () =>
    expect(districtSpoken('Denov tumani', 'men denov tumanidan')).toBe('Denov tumani'));
  it('aytilmagan tuman olib tashlanadi', () =>
    expect(districtSpoken('Termiz shahri', 'salom men shohista telefonim 94 231')).toBe(''));
});

describe('dedupeDoctors', () => {
  it('bir odamning qatorlarini birlashtiradi', () => {
    expect(people).toHaveLength(6);
    expect(people.find((p) => p.first_name === 'Akmal').specialties).toEqual(['xirurg', 'urolog']);
  });
});

describe('matchDoctorByName', () => {
  it('bemor familiyasi shifokor deb olinmaydi (Qurbonova != Qurbonov)', () => {
    const r = matchDoctorByName(people, "salom men shohista qurbonova telefonim 94 ginekologga yozing", 'Shohista Qurbonova');
    expect(r.doctor).toBeNull();
  });
  it('familiya + suffiks bilan topiladi', () => {
    const r = matchDoctorByName(people, 'bemor dilshod karimov doktor qurbonovga kirmoqchi', 'Dilshod Karimov');
    expect(r.doctor?.last_name).toBe('Qurbonov');
  });
  it('ism bo\'yicha bitta shifokor (Jamshid)', () => {
    const r = matchDoctorByName(people, 'men jamshid shifokorga yozilmoqchiman', 'Alisher Berdiyev');
    expect(r.doctor?.first_name).toBe('Jamshid');
  });
  it('umumiy familiya — noaniq, nomzodlar qaytadi', () => {
    const r = matchDoctorByName(people, 'tursunpolatov doktorga yozilaman', 'Nodira Ahmedova');
    expect(r.doctor).toBeNull();
    expect(r.ambiguous).toBe(true);
    expect(r.candidates.length).toBeGreaterThanOrEqual(2);
  });
  it('familiya + ism noaniqlikni yechadi', () => {
    const r = matchDoctorByName(people, 'islom tursunpulatov doktorga', 'Ali Valiyev');
    expect(r.doctor?.first_name).toBe('Islom');
  });
});

describe('matchDoctorBySpecialty / pickDoctor', () => {
  it('yo\'nalishda ko\'p shifokor bo\'lsa tasodifiy tanlanmaydi', () => {
    const r = matchDoctorBySpecialty(people, 'ginekologga yozing');
    expect(r.doctor).toBeNull();
    expect(r.ambiguous).toBe(true);
    expect(r.candidates.length).toBe(3);
  });
  it('hech narsa aytilmasa bo\'sh', () => {
    expect(pickDoctor(people, 'salom men ali telefonim 90', 'Ali').doctor).toBeNull();
  });
  it('takror qator: nutqdagi yo\'nalishga mos qator tanlanadi', () => {
    const jam = people.find((p) => p.first_name === 'Jamshid');
    expect(rowForSpecialty(jam, 'jamshid xirurgga').id).toBe('7');
    expect(rowForSpecialty(jam, 'jamshid shifokorga').id).toBe('6');
  });
});
