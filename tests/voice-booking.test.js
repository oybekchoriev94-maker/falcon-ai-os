import { describe, it, expect } from 'vitest';
import { matchBooking, parseDate, parseTime, recognizeBooking, fold } from '../backend/services/voice-booking.js';

const doctors = [
  { id: 'd1', first_name: 'Ortiq', last_name: 'Qurbonov', specialty: 'rentgen' },
  { id: 'd2', first_name: 'Aziz', last_name: 'Karimov', specialty: 'urolog' },
  { id: 'd3', first_name: 'Barno', last_name: 'Musayeva', specialty: 'uzi' },
];
const svc = (id, name, category, specialty = null, is_consultation = false) =>
  ({ id, name, category, specialty, is_consultation, price: 1000 });
const services = [
  svc('c1', 'Urolog qabuli', 'Shifokor qabuli', 'urolog', true),
  svc('u1', 'Bryushnaya polost', 'UZI'),
  svc('u2', 'Beremennost', 'UZI'),
  svc('u3', 'Pochki', 'UZI'),
  svc('r1', 'Bosh rentgen tekshiruvi', 'Rentgen'),
  svc('l1', 'Bioximicheskie analizi krovi: Saxar', 'Laboratoriya'),
];
const match = (t) => matchBooking(t, { doctors, services });
const ids = (t) => match(t).map((o) => `${o.service.id}:${o.doctor?.id || '-'}`);

describe('ovozli qabul: moslashtirish', () => {
  it("yo'nalish aytilsa — o'sha shifokor qabuli", () => {
    expect(ids('menga urologga yozing')).toEqual(['c1:d2']);
  });

  it("familiya qo'shimcha va boshqa imlo bilan ham topiladi", () => {
    expect(ids('kurbonovga bosh rentgen kerak')).toEqual(['r1:d1']);
  });

  it("o'zbekcha a'zo nomi ruscha xizmat nomiga ulanadi", () => {
    expect(ids('qorin uzi qildirmoqchiman')).toEqual(['u1:-']);
    expect(ids('homiladorlik uzisi')).toEqual(['u2:-']);
    expect(ids('buyrak uzi')).toEqual(['u3:-']);
    expect(ids("qand tahlili")).toEqual(['l1:-']);
  });

  it("bo'lim aytilsa — faqat o'sha bo'lim ro'yxati", () => {
    expect(match('uzi qildirmoqchiman').map((o) => o.service.category)).toEqual(['UZI', 'UZI', 'UZI']);
  });

  it("aloqasiz gap — taklif yo'q", () => {
    expect(match('havo bugun yaxshi')).toEqual([]);
    expect(match('')).toEqual([]);
  });

  it("familiyadoshlardan aytilgan yo'nalishdagisi tanlanadi", () => {
    const two = [...doctors, { id: 'd4', first_name: 'Xoltoji', last_name: 'Qurbonov', specialty: 'reproduktolog' }];
    const r = matchBooking('qurbonovga bosh rentgen', { doctors: two, services });
    expect(r.map((o) => o.doctor?.id)).toEqual(['d1']);
  });

  it("to'liq so'z qisman moslikdan ustun, EKG va o'pka topiladi", () => {
    const more = [
      ...services,
      svc('r2', "Burun bo'shlig'i", 'Rentgen'),
      svc('r3', "Ko'krak qafasi", 'Rentgen'),
      svc('e1', 'EKG', 'EKG'),
      svc('l2', 'QONNING UMUMIY TAXLILI', 'Laboratoriya'),
      svc('l3', 'QON GURUXI', 'Laboratoriya'),
    ];
    const find = (t) => matchBooking(t, { doctors, services: more }).map((o) => o.service.id);
    expect(find('bosh rentgen')).toEqual(['r1']);
    expect(find("o'pka rentgeni")).toEqual(['r3']);
    expect(find('ekg')).toEqual(['e1']);
    expect(find('qon tahlili')).toEqual(['l3', 'l2']);
  });

  it('kirill matni ham o\'qiladi', () => {
    expect(fold('уролог')).toBe('urolog');
    expect(ids('к урологу')).toEqual(['c1:d2']);
  });
});

describe('ovozli qabul: sana va vaqt', () => {
  const today = '2026-12-23'; // chorshanba

  it('sana', () => {
    expect(parseDate('bugun', today)).toBe('2026-12-23');
    expect(parseDate('ertaga urologga', today)).toBe('2026-12-24');
    expect(parseDate('indinga', today)).toBe('2026-12-25');
    expect(parseDate('juma kuni', today)).toBe('2026-12-25');
    expect(parseDate('shanba kuni', today)).toBe('2026-12-26');
    expect(parseDate('dushanba', today)).toBe('2026-12-28');
    expect(parseDate('5 yanvar', today)).toBe('2027-01-05');
    expect(parseDate('urologga', today)).toBeNull();
  });

  it('vaqt', () => {
    expect(parseTime('soat 10 da')).toBe('10:00');
    expect(parseTime('soat 3 yarimda')).toBe('15:30');
    expect(parseTime('14:30 ga')).toBe('14:30');
    expect(parseTime('ertaga')).toBeNull();
  });
});

describe('ovozli qabul: recognizeBooking', () => {
  const pool = {
    query: async (sql) => ({ rows: sql.includes('services_catalog') ? services : doctors }),
  };
  const audio = `data:audio/webm;base64,${Buffer.from('ovoz').toString('base64')}`;

  it('audio STT dan o\'tadi', async () => {
    const r = await recognizeBooking(pool, 't', { audio_base64: audio }, async () => ({ text: 'urologga' }));
    expect(r.status).toBe(200);
    expect(r.body.options[0].doctor.name).toBe('Karimov Aziz');
  });

  it('STT ishlamasa 503, ichki xato matni bemorga chiqmaydi', async () => {
    const r = await recognizeBooking(pool, 't', { audio_base64: audio }, async () => ({ text: '', error: 'ECONNREFUSED' }));
    expect(r.status).toBe(503);
    expect(r.body.error).not.toContain('ECONNREFUSED');
  });

  it("bo'sh so'rov rad etiladi", async () => {
    const r = await recognizeBooking(pool, 't', {}, async () => ({ text: '' }));
    expect(r.status).toBe(422);
  });
});
