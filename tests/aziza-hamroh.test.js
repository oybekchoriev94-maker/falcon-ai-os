import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const db = vi.hoisted(() => ({ kb: [], services: [], doctors: [] }));
vi.mock('../backend/db.js', () => ({
  connectPg: async () => {},
  unsafeQuery: {
    q: async (sql) => {
      if (/aziza_knowledge_base/.test(sql)) return db.kb;
      if (/services_catalog/.test(sql)) return db.services;
      if (/FROM doctors/.test(sql)) return db.doctors;
      return [];
    },
  },
}));

const { midwifeAgent, statedOwnWeek } = await import('../ai/agents/midwife-agent.js');
const { AZIZA_GOLDEN_KNOWLEDGE_BASE } = await import('../scripts/seed_aziza_knowledge_base.js');
const { serviceLabel } = await import('../backend/services/service-label.js');
const { toSpeech, clipId, findClip, readClip } = await import('../backend/services/aziza-voice.js');
const { maskNumbers, saveUnanswered } = await import('../backend/services/aziza-questions.js');
const { REMINDERS, dueReminders, gestationDays, reminderText, tickPregnancyReminders } = await import('../backend/cron/pregnancy-reminders.js');
const { default: azizaAdminRoutes, parseAnswer } = await import('../backend/routes/aziza-admin.js');
const { todayInTashkent } = await import('../backend/services/voice-booking.js');

const KB = AZIZA_GOLDEN_KNOWLEDGE_BASE.map((e, i) => ({ id: i, ...e }));
// Klinika katalogidagi haqiqiy nomlar (DIGIMED yozuvi)
const svc = (id, category, name, price, extra = {}) => ({ id, category, name, price, is_consultation: false, ...extra });
const uzi = ['1 organ', 'Beremennost', 'Beremennost (dvoynya)', 'Beremennost (troynya)', 'Beremenost + dopler', 'Bryushnaya polost',
  'Follikulometriya', 'Maliy taz', 'Molochnaya jeleza', 'Prostata', 'Shitovidnaya jeleza'];
const consult = (id, name, specialty, price) => svc(id, 'Shifokor qabuli', name, price, { is_consultation: true, specialty });

beforeEach(() => {
  db.kb = KB;
  db.services = [
    ...uzi.map((n, i) => svc(`u${i}`, 'UZI', n, 80000 + i)),
    svc('l1', 'Laboratoriya', 'QONNING UMUMIY TAXLILI', 65000),
    svc('l2', 'Laboratoriya', 'SIYDIKNING UMUMIY TAXLILI', 35000),
    svc('l3', 'Laboratoriya', 'Bioximicheskie analizi krovi: Saxar', 22000),
    svc('l4', 'Laboratoriya', 'GARMON: Estradiol', 70000),
    svc('l5', 'Laboratoriya', 'GORMONALNIE ISSLEDOVANIYa: Estradiol (E2)', 70000),
    svc('l6', 'Laboratoriya', 'Bioximicheskie analizi krovi: Obshiy belok', 22000),
    svc('l7', 'Laboratoriya', 'QON GURUXI REZUS – FAKTOR', 65000),
    svc('e1', 'EKG', 'EKG', 55000),
    consult('c1', 'Reproduktolog — 1-qabul', 'reproduktolog', 200000),
    consult('c2', 'Reproduktolog — qayta qabul', 'reproduktolog', 100000),
    consult('c3', 'Urolog qabuli', 'urolog', 80000),
  ];
  db.doctors = [
    { id: 'du', first_name: 'Uzichi', last_name: 'Birinchi', specialty: 'uzi' },
    ...Array.from({ length: 7 }, (_, i) => ({ id: `dr${i}`, first_name: `Ism${i}`, last_name: `Familiya${i}`, specialty: 'reproduktolog' })),
    { id: 'dl', first_name: 'Laborant', last_name: 'Ikkinchi', specialty: 'laborant' },
  ];
});
afterEach(() => { vi.unstubAllEnvs(); });

const clinicDoctors = [{ id: 'dr0', full_name: 'Ona Shifokor', specialty: 'Reproduktolog-ginekolog' }];
const ask = (message) => midwifeAgent.handler({ message, clinic_doctors: clinicDoctors, tenant_id: 't' });

describe('Aziza: qabulga yozish', () => {
  it('"ertaga UZIga yozing" — homiladorlik UZIlari, UZI shifokori va sana', async () => {
    const { booking } = await ask('ertaga UZIga yozing');
    expect(booking.services[0].name).toMatch(/^Homiladorlik UZI/);
    expect(booking.services.length).toBeLessThanOrEqual(6);
    expect(booking.services[0].doctors).toEqual([{ id: 'du', name: 'Birinchi Uzichi' }]);
    expect(booking.date > todayInTashkent()).toBe(true);
  });

  it('ginekologga — har xizmatda barcha 7 shifokor', async () => {
    const { booking } = await ask('dushanba kuni soat 10 ga ginekologga yozib qo\'ying');
    expect(booking.services.map((s) => s.id)).toEqual(expect.arrayContaining(['c1', 'c2']));
    expect(booking.services[0].doctors).toHaveLength(7);
    expect(booking.time).toBe('10:00');
  });

  it.each([
    ['qonning umumiy tahliliga yozing', 'l1'], ['qalqonsimon bez uziga yozilmoqchiman', 'u10'],
    ['1-skriningga yozing', 'u1'], ['запишите: zapis na uzi beremennost', 'u1'],
  ])('%s', async (q, id) => {
    expect((await ask(q)).booking.services.map((s) => s.id)).toContain(id);
  });

  it('shifokori yo\'q xizmat (EKG) — bo\'sh ro\'yxat, klient qabulxonaga yo\'naltiradi', async () => {
    expect((await ask('EKG ga yozing')).booking.services[0]).toMatchObject({ id: 'e1', doctors: [] });
  });

  it('nima kerakligi aytilmasa — tanlov', async () => {
    const r = await ask('qabulga yozing');
    expect(r.choices.length).toBeGreaterThan(1);
    for (const c of r.choices) expect((await ask(c)).booking.services.length).toBeGreaterThan(0);
  });

  it('juda ko\'p xizmat mos kelsa — tanlov, tanlangani bitta xizmatga olib boradi', async () => {
    db.services = [...db.services, svc('l8', 'Laboratoriya', 'X1', 1), svc('l9', 'Laboratoriya', 'X2', 2)];
    const r = await ask('tahlilga yozing');
    expect(r.booking).toBeUndefined();
    expect((await ask(r.choices.find((c) => /Qonning umumiy/.test(c)))).booking.services.map((s) => s.id)).toContain('l1');
  });

  it('xavfli belgi va dori yozilishdan ustun', async () => {
    vi.stubEnv('TELEGRAM_TOKEN_PATIENT', '');
    expect(await ask('qon ketyapti, shifokorga yozing')).toMatchObject({ urgency: 'red' });
    const drug = await ask('toksikozga dori yozib bering');
    expect(drug.booking).toBeUndefined();
    expect(drug.reply).toContain('faqat shifokoringiz tayinlaydi');
  });

  it.each(['1-skrining UZI qachon qilinadi?', 'Roddomga nimalarni olib borish kerak', 'kuniga qancha suv ichsam bo\'ladi'])(
    'savol yozilish deb tushunilmaydi: %s', async (q) => {
      const r = await ask(q);
      expect(r.booking).toBeUndefined();
      expect(r.kb_matches || r.choices).toBeTruthy();
    });
});

describe('Aziza: narx nomlari', () => {
  it('ruscha nom o\'zbekcha chiqadi, takror xizmat bitta', async () => {
    expect((await ask('Homiladorlik UZI narxi')).reply).toContain('Homiladorlik UZI (egizak)');
    const { reply } = await ask('estradiol narxi qancha');
    expect(reply.match(/estradiol/gi)).toHaveLength(1);
  });
  it('qon tahlili — umumiy tahlil, biokimyo emas', async () => {
    expect((await ask('qon tahlili narxi qancha')).reply).toContain('Qonning umumiy tahlili');
    expect((await ask('qand tahlili narxi')).reply).toContain('qand (glyukoza)');
  });
  it('ro\'yxatda yo\'q nom o\'zgarmaydi', () => {
    expect(serviceLabel("Tizza bo'g'imi")).toBe("Tizza bo'g'imi");
    expect(serviceLabel('KOAGULOGRAMMA: Fibrinogen')).toBe('Qon ivishi: Fibrinogen');
  });
});

describe('Aziza: muddat', () => {
  it.each([['14 haftalikman', 14], ['12 haftadaman, suv ichsam bo\'ladimi', 12], ['homilam 20 hafta', 20], ['14 hafta', 14]])(
    'o\'z muddati: %s', (t, w) => expect(statedOwnWeek(t)).toBe(w));
  it.each(['30 haftada nima bo\'ladi?', '1-skrining 11 haftada qilinadimi', '2-skrining (18–21 hafta) Anatomik UZI qoidalari'])(
    'savoldagi hafta kartaga yozilmaydi: %s', (t) => expect(statedOwnWeek(t)).toBeNull());
});

describe('Aziza: ovoz', () => {
  it('raqamlar to\'g\'ri o\'qiladi', () => {
    expect(toSpeech('1-skrining 11 hafta 0 kundan')).toBe("Birinchi skrining o'n bir hafta nol kundan");
    expect(toSpeech('2- va 3-trimestrda')).toBe('Ikkinchi va uchinchi trimestrda');
    expect(toSpeech('(18–21 hafta)')).toBe("(o'n sakkiz-yigirma bir hafta)");
    expect(toSpeech('1.5–2 litr, (1.5-2 l) suv')).toBe('Bir yarim-ikki litr, (bir yarim-ikki litr) suv');
    expect(toSpeech('28-haftadan 40-50% ga, 100 dan, 103 ga')).toBe("Yigirma sakkizinchi haftadan qirq-ellik foizga, bir yuzdan, bir yuz uchga");
  });
  it('hech bir tasdiqlangan matnda o\'qilmagan raqam qolmaydi', () => {
    for (const k of KB) expect(toSpeech(k.content)).not.toMatch(/\d/);
  });
  it('matn o\'zgarsa eski ovoz chalinmaydi', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aziza-'));
    await fs.writeFile(path.join(dir, `${clipId('Eski matn')}.mp3`), 'x');
    expect(await findClip('Eski matn', dir)).toBe(clipId('Eski matn'));
    expect(await findClip('Yangi matn', dir)).toBeNull();
    expect(await readClip('../../etc/passwd', dir)).toBeNull();
    await fs.rm(dir, { recursive: true });
  });
});

describe('Aziza: javobsiz savollar', () => {
  it('telefon raqami yashiriladi, hafta va narx qoladi', () => {
    expect(maskNumbers('menga +998 90 123 45 67 ga telefon qiling, 20 hafta')).toBe('menga ••• ga telefon qiling, 20 hafta');
  });
  it('bemor kimligi saqlanmaydi, bo\'sh savol yozilmaydi', async () => {
    const pool = { query: vi.fn(async () => ({ rows: [] })) };
    await saveUnanswered(pool, 't', '???');
    expect(pool.query).not.toHaveBeenCalled();
    await saveUnanswered(pool, 't', 'Samolyotda uchsam bo\'ladimi?');
    expect(pool.query.mock.calls[0][1]).toEqual(['t', 'samolyotda uchsam boladimi', "Samolyotda uchsam bo'ladimi?"]);
  });
  it('javob tekshiriladi', () => {
    expect(parseAnswer({ title: 'Uchish', content: 'qisqa' }).error).toBeTruthy();
    expect(parseAnswer({ title: 'Samolyotda uchish', content: 'Shifokor bilan maslahatlashing.', triage_hint: 'red', keywords: 'a, b,a' }))
      .toMatchObject({ triage: 'green', keywords: ['a', 'b'] });
  });

  async function admin(role, method, url, body, rows = () => []) {
    const calls = [];
    const pool = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: rows(sql) }; } };
    const checkRole = (...ok) => (req, res, next) => (ok.includes(role) ? next() : res.status(403).json({}));
    const app = express().use(express.json(), (req, _res, next) => { req.user = { id: 'x', username: 'dr', tenant_id: 't' }; next(); });
    app.use(azizaAdminRoutes(pool, checkRole));
    const server = app.listen(0);
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
        method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
      });
      return { status: res.status, calls };
    } finally { server.close(); }
  }
  const answer = { title: 'Samolyotda uchish', content: 'Bu shifokor yozgan sinov javobi matni.', question_id: '11111111-1111-1111-1111-111111111111' };

  it('javobni faqat shifokor yozadi, admin ko\'radi', async () => {
    for (const role of ['admin', 'ceo', 'receptionist']) expect((await admin(role, 'POST', '/answers', answer)).status).toBe(403);
    expect((await admin('admin', 'GET', '/questions')).status).toBe(200);
    expect((await admin('receptionist', 'GET', '/questions')).status).toBe(403);
  });

  it('javob yozilsa savol yopiladi va o\'sha savol keyin topiladi', async () => {
    const { status, calls } = await admin('doctor', 'POST', '/answers', answer, (sql) => {
      if (/FROM aziza_questions/.test(sql)) return [{ id: answer.question_id, question: 'Uchoqda uchsam zararmi?' }];
      if (/INSERT/.test(sql)) return [{ id: 'kb1', title: answer.title }];
      return [];
    });
    expect(status).toBe(201);
    const insert = calls.find((c) => /INSERT/.test(c.sql));
    expect(insert.params[2]).toContain('Uchoqda uchsam zararmi?');
    expect(calls.find((c) => /status = 'answered'/.test(c.sql)).params).toEqual(['kb1', answer.question_id, 't']);
    db.kb = [...KB, { id: 99, title: answer.title, content: answer.content, keywords: insert.params[2], triage_hint: 'green' }];
    expect((await ask('Uchoqda uchsam zararmi?')).reply).toContain(answer.content);
  });
});

describe('Aziza: hafta eslatmalari', () => {
  const kinds = (weeks, days = 0, sent = []) => dueReminders(weeks * 7 + days, sent).map((r) => r.kind);
  it('muddatlar', () => {
    expect(kinds(9, 6)).toEqual([]);
    expect(kinds(10)).toEqual(['skrining_1']);
    expect(kinds(13, 6)).toEqual(['skrining_1']);
    expect(kinds(14)).toEqual([]);
    expect(kinds(20)).toEqual(['skrining_2']);
    expect(kinds(20, 0, ['skrining_2'])).toEqual([]);
    expect(kinds(34)).toEqual(['skrining_3', 'sumka']);
    expect(kinds(40)).toEqual([]);
    expect(dueReminders(null)).toEqual([]);
  });
  it('har eslatma tasdiqlangan yozuvga bog\'langan', () => {
    for (const r of REMINDERS) expect(KB.filter((k) => k.title.startsWith(r.title))).toHaveLength(1);
  });
  it('kun hisobi va chegaralar', () => {
    expect(gestationDays('2026-12-01', '2026-12-29')).toBe(28);
    expect(gestationDays('2027-01-01', '2026-12-29')).toBeNull();
    expect(gestationDays('2025-01-01', '2026-12-29')).toBeNull();
    expect(reminderText(REMINDERS[0], 72, 'MATN')).toMatch(/10-haftasidasiz[\s\S]*yaqinlashdi[\s\S]*MATN/);
  });

  const run = async ({ hour = 10, kb = [{ content: 'TASDIQLANGAN' }], reply = { ok: true }, sent = [] } = {}) => {
    vi.stubEnv('TELEGRAM_TOKEN_PATIENT', 'sinov');
    const calls = [];
    const q = async (sql, params) => {
      calls.push(sql);
      if (/FROM telegram_users/.test(sql)) return [{ tenant_id: 't', telegram_id: '7', lmp: '2026-08-11', code: 'oqtosh', sent }]; // 20 hafta
      if (/aziza_knowledge_base/.test(sql)) return kb;
      return [{ id: 'log' }];
    };
    const fetchImpl = vi.fn(async () => ({ json: async () => reply }));
    const n = await tickPregnancyReminders({ now: new Date(`2026-12-29T${String(hour - 5).padStart(2, '0')}:20:00Z`), q, fetchImpl });
    return { n, calls, fetchImpl };
  };
  it('yuboriladi, to\'xtatish tugmasi bor', async () => {
    const { n, fetchImpl } = await run();
    expect(n).toBe(1);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.text).toContain('TASDIQLANGAN');
    expect(JSON.stringify(body.reply_markup)).toContain('aziza_stop');
  });
  it('kechasi, tasdiqlanmagan matn yoki allaqachon yuborilgan bo\'lsa — ketmaydi', async () => {
    expect((await run({ hour: 8 })).fetchImpl).not.toHaveBeenCalled();
    expect((await run({ hour: 19 })).fetchImpl).not.toHaveBeenCalled();
    expect((await run({ kb: [] })).fetchImpl).not.toHaveBeenCalled();
    expect((await run({ sent: ['skrining_2'] })).fetchImpl).not.toHaveBeenCalled();
  });
  it('bot bloklangan bo\'lsa eslatma o\'chadi, boshqa xatoda keyin qayta uriniladi', async () => {
    expect((await run({ reply: { ok: false, error_code: 403 } })).calls.some((s) => /aziza_reminders = false/.test(s))).toBe(true);
    expect((await run({ reply: { ok: false, error_code: 500 } })).calls.some((s) => /DELETE FROM aziza_reminder_log/.test(s))).toBe(true);
  });
});
