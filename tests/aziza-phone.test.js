import { beforeEach, describe, expect, it } from 'vitest';
import { sayDate, spokenDate, spokenName, spokenTime, step } from '../backend/services/aziza-phone.js';

// 2 yanvar 2027 — shanba
const TODAY = '2027-01-02';
const svc = (id, name, specialty, price, is_consultation = true) => ({ id, name, specialty, price, is_consultation, category: is_consultation ? 'Qabul' : 'UZI', label: name });
const catalog = {
  services: [
    svc('r1', 'Reproduktolog — 1-qabul', 'reproduktolog', 200000),
    svc('r2', 'Reproduktolog — qayta qabul', 'reproduktolog', 100000),
    svc('r3', "Shifokor ko'rigi (reproduktolog)", 'reproduktolog', 150000),
    svc('u1', 'Urolog qabuli', 'urolog', 80000),
    svc('t1', 'Terapevt qabuli', 'terapevt', 70000),
    svc('x1', 'Beremennost', 'uzi', 80000, false),
  ],
  doctors: [
    { id: 'd1', first_name: 'Nodira', last_name: 'Sinovova', specialty: 'Reproduktolog' },
    { id: 'd2', first_name: 'Anvar', last_name: 'Namunayev', specialty: 'urolog' },
    { id: 'd3', first_name: 'Bahrom', last_name: 'Tajribayev', specialty: 'urolog' },
    { id: 'd4', first_name: 'Salim', last_name: 'Misolov', specialty: 'terapevt' },
  ],
};

let env, s, last, booked, busy;
const times = ['08:00', '09:00', '10:30', '11:00', '14:00', '15:00', '15:30', '16:00'];
beforeEach(() => {
  booked = []; busy = new Set(); s = {};
  env = {
    catalog, today: TODAY, phone: '+998901234567', address: 'Termiz tumani',
    slots: async (doctor, date) => (new Date(`${date}T00:00:00Z`).getUTCDay() === 0 ? [] : times.map((time) => ({
      time, scheduled_at: `${date}T${time}`, available: !busy.has(`${doctor} ${date} ${time}`) && date !== TODAY }))),
    book: async (f) => { booked.push({ ...f }); return { ok: true }; },
  };
});
const go = async (...texts) => {
  for (const text of texts) {
    last = await step(s, text === null ? { event: 'silence' } : { event: 'say', text }, env);
    s = JSON.parse(JSON.stringify(last.state)); // bazada JSON bo'lib saqlanadi
  }
  return last;
};
const start = async () => { last = await step(s, { event: 'start' }, env); s = last.state; return last; };

describe("to'liq yozilish", () => {
  it('qadam-baqadam', async () => {
    expect((await start()).say).toMatch(/raqamli yordamchi.*saqlanadi.*Qaysi shifokorga/);
    expect((await go('Assalomu alaykum, urologga yozilmoqchi edim')).say).toMatch(/Urolog qabuli, narxi sakson ming so'm\. Qaysi kunga/);
    expect((await go('Dushanba kuniga')).say).toMatch(/Dushanba kuni.*bo'sh joy bor/);
    expect((await go("Soat to'qqizda bo'ladi")).say).toMatch(/Familiya va ismingiz/);
    expect((await go("Karimov Sherzod bo'laman")).say).toMatch(/Karimov Sherzod, dushanba kuni, to'rtinchi yanvar ertalab soat to'qqizda.*To'g'rimi/);
    expect((await go("Ha, to'g'ri")).say).toMatch(/yozildingiz/);
    expect(booked).toHaveLength(1);
    expect(booked[0]).toMatchObject({ service_id: 'u1', date: '2027-01-04', time: '09:00', name: 'Karimov Sherzod', phone: '+998901234567' });
    expect((await go("Yo'q, rahmat")).next).toBe('tamom');
    expect(booked).toHaveLength(1);
  });

  it.each([['Reprodukt qabuliga', 'variants'], ['orologga yozing', 'u1'], ['terapistga', 't1']])('buzilib eshitilgan: %s', async (t, want) => {
    await start();
    await go(t);
    expect(want === 'variants' ? s.variants.length : s.service_id).toBe(want === 'variants' ? 3 : want);
  });

  it('hammasi bitta gapda', async () => {
    await start();
    expect((await go('Dushanba kuni soat 15:00 ga terapevtga yozib qoying')).say).toMatch(/Familiya/);
    expect(s).toMatchObject({ service_id: 't1', date: '2027-01-04', time: '15:00' });
  });

  it('reproduktolog: birinchi yoki qayta qabul aniqlanadi', async () => {
    await start();
    expect((await go('Reproduktologga yozilaman')).say).toMatch(/Qaysi biri kerak/);
    await go('birinchi marta boraman');
    expect(s.service_id).toBe('r1');
  });

  it("yakshanbada ish yo'q — keyingi kun taklif qilinadi", async () => {
    await start();
    expect((await go('urolog', 'ertaga')).say).toMatch(/Ertaga bo'sh vaqt yo'q\. Eng yaqini dushanba/);
  });

  it('band vaqtga eng yaqinlari taklif qilinadi; biri band bo\'lsa ikkinchi shifokor', async () => {
    busy.add('d2 2027-01-04 09:00');
    await start();
    await go('urologga dushanba kuni soat 9 da');
    expect(s.slot_doctor).toBe('d3');
    busy.add('d3 2027-01-04 09:00'); s = {}; await start();
    expect((await go('urologga dushanba kuni soat 9 da')).say).toMatch(/to'qqizga joy yo'q.*sakkizda/);
  });

  it('tasdiqda "yo\'q" — yozilmaydi, vaqt o\'zgartiriladi', async () => {
    await start();
    await go('urologga dushanba kuni soat 9 da', 'Karimov Sherzod');
    expect((await go("yo'q")).say).toMatch(/Nimani o'zgartiramiz/);
    expect((await go('vaqtni')).say).toMatch(/bo'sh joy bor/);
    expect((await go('uch yarimda')).say).toMatch(/uch yarimda.*To'g'rimi/);
    expect(booked).toHaveLength(0);
  });

  it("ism o'rniga vaqt aytsa — vaqt almashadi, ismga yozilmaydi", async () => {
    await start();
    await go('urologga dushanba kuni soat 11 da');
    expect((await go("Soat 9 da bo'ladi, o'tdi")).say).toMatch(/Familiya/);
    expect(s.time).toBe('09:00');
    expect(s.name).toBeFalsy();
  });

  it('tasdiqda ismini to\'g\'rilasa', async () => {
    await start();
    await go('urologga dushanba kuni soat 9 da', 'Karimov Shertot');
    expect((await go('Karimov Sherzod')).say).toMatch(/Karimov Sherzod.*To'g'rimi/);
    expect(booked).toHaveLength(0);
  });

  it('tasdiq paytida vaqt band bo\'lib qolsa qayta taklif', async () => {
    env.book = async () => { busy.add('d2 2027-01-04 09:00').add('d3 2027-01-04 09:00'); return { ok: false, taken: true }; };
    await start();
    expect((await go('urologga dushanba kuni soat 9 da', 'Karimov Sherzod', 'ha')).say).toMatch(/hozirgina band/);
    expect(s.step).toBe('time');
  });

  it('raqam yashirin bo\'lsa telefon so\'raladi', async () => {
    env.phone = null;
    await start();
    expect((await go('urologga dushanba kuni soat 9 da', 'Karimov Sherzod')).say).toMatch(/Telefon raqamingiz/);
    await go('90 123 45 67');
    expect(s).toMatchObject({ phone: '+998901234567', step: 'confirm' });
  });
});

describe('savollar va xodimga ulash', () => {
  it('narx, manzil, hujjat — javob berib davom etadi', async () => {
    await start();
    expect((await go('Terapevt qabuli qancha turadi')).say).toMatch(/Terapevt qabuli, narxi yetmish ming so'm/);
    expect((await go('Klinika qayerda joylashgan')).say).toMatch(/Termiz tumani.*Qaysi/);
    expect((await go("o'zim bilan nima olib boray")).say).toMatch(/Pasport/);
    expect(last.next).toBe('listen');
  });

  it.each(['Operatorga ulang', 'Menga xodim kerak', 'odam bilan gaplashmoqchiman'])('%s → xodim', async (t) => {
    await start();
    expect((await go(t)).next).toBe('xodim');
  });

  it.each(['Ayolim homilador qon ketyapti', "Otam hushidan ketdi", "Ko'kragim qattiq og'riyapti", 'nafas ololmayapti'])('xavf: %s → 103 va xodim', async (t) => {
    await start();
    expect(await go(t)).toMatchObject({ next: 'xodim', say: expect.stringContaining('bir yuz uch') });
  });

  it('xavf ism bosqichida ham ushlanadi', async () => {
    await start();
    await go('urologga dushanba kuni soat 9 da');
    expect((await go('voy qon ketyapti')).state.reason).toBe('xavf');
  });

  it('UZI: bazada mutaxassis bo\'lmasa — xodim yozadi', async () => {
    await start();
    expect(await go('UZIga yozilmoqchiman, homiladorlik')).toMatchObject({ next: 'xodim' });
  });

  it('UZI va rentgenni o\'zi yozadi, "bormi" savoliga javob beradi', async () => {
    env.catalog = { services: [...catalog.services, svc('g1', 'Tizza bo\'g\'imi', 'x', 90000, false)].map((v) => (v.id === 'g1' ? { ...v, category: 'Rentgen' } : v)),
      doctors: [...catalog.doctors, { id: 'd8', first_name: 'A', last_name: 'Uziyev', specialty: 'uzi' }, { id: 'd9', first_name: 'B', last_name: 'Nuriyev', specialty: 'rentgen' }] };
    expect((await start()).say).toMatch(/UZI yoki rentgen\?/);
    expect((await go('Sizlarda rentgen bormi?')).say).toMatch(/Ha, bor\. Qaysi a'zoning/);
    expect((await go('tizzamni')).say).toMatch(/Tizza bo'g'imi rentgeni, narxi to'qson ming so'm\. Qaysi kunga/);
    await go('dushanba kuni', "to'qqizu qirqqa");
    expect(s.step).toBe('time');
    s = {}; await start();
    expect((await go('Homilador ayolimni UZIga yozdirmoqchiman')).say).toMatch(/Homiladorlik UZIsi, narxi sakson ming/);
    await go('dushanba kuni soat 9 da', 'Karimova Nilufar', 'ha');
    expect(booked.at(-1)).toMatchObject({ service_id: 'x1', slot_doctor: 'd8' });
    expect((await go('Sizlarda rentgen bormi, rentgen?')).next).toBe('listen');
    expect(last.say).toMatch(/rentgeni kerak/);
    expect((await go('Qanday xizmatlar bor?')).say).toMatch(/qabuli, UZI va rentgen bor/);
  });

  it('uch marta tushunmasa yoki jim bo\'lsa — xodim', async () => {
    await start();
    expect((await go('hmm', 'nima desam ekan')).next).toBe('listen');
    expect((await go('ana shunaqa')).next).toBe('xodim');
    s = {}; await start();
    expect((await go(null, null)).next).toBe('listen');
    expect((await go(null)).next).toBe('xodim');
  });

  it('qaytib tushunsa hisob nolga tushadi', async () => {
    await start();
    await go(null, null, 'urolog', null, null);
    expect(last.next).toBe('listen');
  });

  it("kasalini aytsa: bir ma'nolisi tushuniladi, qaysi shifokorni bilmasa — xodim", async () => {
    await start();
    expect((await go("Farzand ko'rolmayapmiz, shunga yozilmoqchi edik")).say).toMatch(/Qaysi biri kerak/);
    s = {}; await start();
    expect((await go('Qaysi shifokorga borishni bilmayman')).next).toBe('xodim');
  });

  it('bekor qilish', async () => {
    await start();
    expect((await go('urolog', 'kerak emas, bekor qiling')).next).toBe('tamom');
  });
});

describe('soat, kun, ism', () => {
  it.each([["soat uchda", 900], ['uch yarimda', 930], ["o'n birda", 660], ['15:30 ga', 930], ['soat 9 da', 540], ["o'n bir yarimda", 690],
    ['bir narsa sormoqchiman', null], ['soat birda', 780], ["uch kundan keyin", null], ['10-yanvar kuni', null], ['ikki kishi boramiz', null],
    ["to'qqizu qirqqa", 580], ["Soat dushanba kuni soat to'qqizu qirqqa yaxshi", 580], ["ikkiyu yigirmaga", 860], ['onam bilan boraman', null], ['sakkiz yarimda', 510], ['ikkiga', 840], ['salom', null]])('%s → %s', (t, want) => expect(spokenTime(t)).toBe(want));
  it.each([["o'n beshinchi yanvar", '2027-01-15'], ['beshinchi yanvarga', '2027-01-05'], ['uch kundan keyin', '2027-01-05'], ['ertaga', '2027-01-03'], ['1-marta boraman', null], ['birinchi marta', null], ['1-martga', '2027-03-01'], ['7-yanvar', '2027-01-07'], ['salom', null]])(
    '%s → %s', (t, want) => expect(spokenDate(t, TODAY)).toBe(want));
  it.each([["Mening ismim Karimova Nilufar", 'Karimova Nilufar'], ["Sherzod Karimov bo'laman", 'Sherzod Karimov'], ['Nilufar', null], ['ha', null],
    ['Dushanba kuniga yozing', null], ["Soat to'qqizda bo'ladi", null], ['menga shifokor kerak', null],
    ["Abdullayev G'ayrat Rustam o'g'li", "Abdullayev G'ayrat Rustam O'g'li"]])('%s → %s', (t, want) => expect(spokenName(t)).toBe(want));
  it('sana o\'qilishi', () => {
    expect(sayDate('2027-01-02', TODAY)).toBe('bugun');
    expect(sayDate('2027-01-12', TODAY)).toBe("seshanba kuni, o'n ikkinchi yanvar");
    expect(sayDate('2027-01-20', TODAY)).toBe('chorshanba kuni, yigirmanchi yanvar');
  });
});

describe("tug'ruq va yotqizish", () => {
  it.each(["Ayolim tug'yapti", 'Dard tutyapti', "Tug'ruq boshlandi shekilli", "Ayolimning to'lg'og'i boshlandi", 'Suvi ketdi'])('xavf: %s → 103', async (t) => {
    await start();
    expect(await go(t)).toMatchObject({ next: 'xodim', say: expect.stringContaining('bir yuz uch') });
    expect(s.reason).toBe('xavf');
  });
  it.each(["Ayolimni tug'ruqqa yotqizmoqchi edik", "Tug'ruqqa yotmoqchiman", "Tug'ishga qachon borsam bo'ladi", 'Palata bormi, yotib davolanmoqchiman', "Tug'ruq qancha turadi"])(
    'yotqizish: %s → xodim', async (t) => {
      await start();
      expect((await go(t)).next).toBe('xodim');
      expect(s.reason).toBe('yotqizish');
    });
  it("tug'ilgan sana yoki ism xodimga yubormaydi", async () => {
    await start();
    expect((await go('urolog', "tug'ilgan kunim ertaga")).next).toBe('listen');
  });
});

describe('tekshiruvdan keyin shifokor qabuli', () => {
  beforeEach(() => {
    env.catalog = { services: catalog.services, doctors: [...catalog.doctors, { id: 'd8', first_name: 'A', last_name: 'Uziyev', specialty: 'uzi' }] };
  });
  it('yozilgach "doktor qabuliga ham" desa — qaysi shifokorligini so\'raydi', async () => {
    await start();
    await go('Homiladorlik UZIsiga', 'dushanba kuni soat 9 da', 'Karimova Nilufar', 'ha');
    expect((await go('Doktor qabuliga ham kirmoqchi edim')).say).toMatch(/Albatta\. Qaysi shifokorga/);
    expect((await go('urolog')).say).toMatch(/Urolog qabuli/);
  });
  it('suhbat o\'rtasida aytsa — eslab qoladi va yozgandan keyin so\'raydi', async () => {
    await start();
    await go('Homiladorlik UZIsiga');
    expect((await go('Dushanba kunga yozasiz, doktor qabuli ham kerak bizga')).say).toMatch(/shundan keyin yozamiz\. Dushanba/);
    expect((await go('soat 9 da', 'Karimova Nilufar', 'ha')).say).toMatch(/yozildingiz.*Endi shifokor qabuli\. Qaysi shifokorga/);
    expect(last.next).toBe('listen');
    expect(booked).toHaveLength(1);
  });
  it('"o\'ziga yozdirmoqchiman" — UZI deb so\'raydi', async () => {
    await start();
    expect((await go("Ayolimni o'ziga yozdirmoqchi edim")).say).toMatch(/Qaysi UZI/);
  });
});
