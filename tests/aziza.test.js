import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';

const db = vi.hoisted(() => ({ kb: [] }));
const services = [
  { id: 's1', name: 'Beremennost', category: 'UZI', price: 150000 },
  { id: 's2', name: 'Pochki', category: 'UZI', price: 80000 },
];
vi.mock('../backend/db.js', () => ({
  connectPg: async () => {},
  unsafeQuery: {
    q: async (sql) => {
      if (/aziza_knowledge_base/.test(sql)) return db.kb;
      if (/services_catalog/.test(sql)) return services;
      return [];
    },
  },
}));

const { midwifeAgent, checkMaternalRedFlag, matchKnowledge } = await import('../ai/agents/midwife-agent.js');
const { AZIZA_GOLDEN_KNOWLEDGE_BASE } = await import('../scripts/seed_aziza_knowledge_base.js');
const KB = AZIZA_GOLDEN_KNOWLEDGE_BASE.map((e, i) => ({ id: i, ...e }));
const doctors = [
  { id: 'u', full_name: 'Uzi Shifokor', specialty: 'UZI mutaxassisi' },
  { id: 'r', full_name: 'Ona Shifokor', specialty: 'Reproduktolog-ginekolog' },
];
const ask = (message) => midwifeAgent.handler({ message, clinic_doctors: doctors, tenant_id: 't' });

let telegram;
beforeEach(() => {
  db.kb = KB;
  telegram = { ok: true };
  vi.stubEnv('TELEGRAM_TOKEN_PATIENT', 'sinov');
  vi.stubEnv('CLINIC_EMERGENCY_CHAT_ID', '1');
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => telegram })));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Aziza: xavfli belgilar', () => {
  it.each([
    'qon ketyapti', 'menda qonli ajralma bor', 'Suvim ketdi', 'suv oqib ketdi', "qornim qattiq og'riyapti",
    'bola qimirlamayapti', 'kechadan beri harakat sezilmayapti', "boshim qattiq og‘riyapti", 'davlenyam 150 ga 90',
    'bosimim oshib ketdi', "ko'z oldim qorong'ilashyapti", 'isitmam 39', 'кровотечение', 'у меня схватки',
    "to'lg'oq boshlandi", 'yuzim shishib ketdi', 'қон кетяпти', 'qon bosimim bir yuz ellik',
  ])('%s', (t) => expect(checkMaternalRedFlag(t)).toBe(true));

  it.each([
    "qon oqimi me'yordami", 'qon tahlili qachon topshiriladi', 'анализ крови', 'kuniga qancha suv ichish kerak',
    "tishim qattiq og'riyapti", 'bola qachon qimirlaydi', '1-skrining UZI qachon qilinadi?', "bel og'rig'i me'yormi",
  ])('signal bermaydi: %s', (t) => expect(checkMaternalRedFlag(t)).toBe(false));
});

it('favqulodda xabarda klinika tasdiqlagan telefon chiqadi', async () => {
  expect((await ask('qon ketyapti'))).toMatchObject({ emergency_phone: '+998888490330' });
});

describe('Aziza: signal holati rost aytiladi', () => {
  it('signal ketgan', async () => {
    const r = await ask('qon ketyapti');
    expect(r).toMatchObject({ urgency: 'red', staff_notified: true });
    expect(r.reply).toContain('Klinikaga signal yuborildi');
  });
  it('signal ketmagan yoki sozlanmagan', async () => {
    telegram = { ok: false, description: 'xato' };
    expect((await ask('qon ketyapti')).reply).toContain('YUBORILMADI');
    vi.stubEnv('CLINIC_EMERGENCY_CHAT_ID', '');
    expect(await ask('qon ketyapti')).toMatchObject({ staff_notified: false });
  });
});

describe('Aziza: faqat tasdiqlangan javob', () => {
  it.each([
    ['1-skrining UZI qachon qilinadi?', '1-skrining (11'],
    ['Toksikozda nima qilish kerak?', 'Erta toksikozda'],
    ["ko'nglim ayniyapti", 'Erta toksikozda'],
    ['Homiladorlikda eng xavfsiz uyqu pozitsiyasi qaysi?', 'Homiladorlikda qaysi yonboshda'],
    ['kuniga qancha suv ichsam bo\'ladi', 'Homiladorlikda qancha suv'],
    ['Roddomga nimalarni olib borish kerak', 'Qachon tug\'ruqxona'],
    ['ich qotishi', 'Homiladorlikda qabziyat'],
    ["belim og'riyapti", 'Homiladorlikda bel'],
    ['tishimni davolatsam bo\'ladimi', 'Homiladorlikda tish'],
    ['bola qachon qimirlaydi', 'Homilaning birinchi'],
    ['siydik tahlilini qanday topshiraman', 'Umumiy siydik'],
    ['qand testiga qanday tayyorlanaman', 'Glyukoza'],
  ])('%s', (q, title) => {
    const found = matchKnowledge(q, KB).map((e) => e.title);
    expect(found.some((t) => t.startsWith(title))).toBe(true);
  });

  it('matn bazadagidek, o\'zgartirilmasdan chiqadi', async () => {
    const r = await ask('Toksikozda nima qilish kerak?');
    expect(r.reply).toContain(KB.find((e) => e.title.startsWith('Erta toksikoz')).content);
  });

  it.each(['kofe ichsam bo\'ladimi', 'siydikda oqsil bor', 'shamolladim', 'kesarcha kesishdan keyin qachon turaman', 'soch bo\'yasam zararmi', 'samolyotda uchsam bo\'ladimi'])(
    'bazada yo\'q: %s', async (q) => {
      const r = await ask(q);
      expect(r).toMatchObject({ unanswered: true, appointment_doctor_id: 'r' });
    });

  it('tasdiqlanmagan (bo\'sh) bazada tibbiy javob yo\'q', async () => {
    db.kb = [];
    expect(await ask('1-skrining UZI qachon qilinadi?')).toMatchObject({ unanswered: true, appointment_doctor_id: 'u' });
  });

  it('shifokor kiritgan qizil ibora favqulodda belgi bo\'ladi', async () => {
    expect(await ask('menda tushish xavfi bor dedi')).toMatchObject({ urgency: 'red' });
    expect(await ask('rentgenga tushsam bo\'ladimi')).not.toMatchObject({ urgency: 'red' });
  });

  it('noaniq savolda mavzular taklif qilinadi, tanlangani javob beradi', async () => {
    const r = await ask('skrining');
    expect(r.choices.length).toBeGreaterThan(1);
    expect((await ask(r.choices[0])).reply).toContain(r.choices[0]);
  });

  it('dori so\'ralsa — faqat shifokor', async () => {
    expect((await ask('toksikozga qanday dori ichay')).reply).toContain('faqat shifokoringiz tayinlaydi');
  });

  it('narx katalogdan, o\'zbekcha so\'rov ruscha nomga ulanadi', async () => {
    expect((await ask('Homiladorlik UZI narxi qancha?')).reply).toMatch(/Homiladorlik UZI: \*\*150 000 so'm/);
  });
});

describe('Aziza: internetdan kirish', () => {
  const calls = [];
  const pool = { query: async (sql, params) => {
    calls.push({ sql, params });
    return { rows: /FROM tenants/.test(sql) ? [{ id: 't', code: 'oqtosh' }] : [] };
  } };
  async function call(method, path, body) {
    vi.unstubAllGlobals();
    const { default: tmaRoutes } = await import('../backend/routes/tma.js');
    const app = express().use(express.json({ limit: '5mb' }));
    app.use('/api/tma', tmaRoutes(pool, {}, pool));
    const server = app.listen(0);
    try {
      return await fetch(`http://127.0.0.1:${server.address().port}/api/tma${path}`, {
        method, headers: { 'Content-Type': 'application/json', 'x-telegram-id': '777' }, body: body && JSON.stringify(body),
      });
    } finally { server.close(); }
  }

  it('bilim bazasi ochiq emas', async () => {
    for (const [m, p] of [['GET', '/aziza/kb'], ['POST', '/aziza/kb'], ['PUT', '/aziza/kb/1'], ['DELETE', '/aziza/kb/1']]) {
      expect((await call(m, p, m === 'GET' ? undefined : { title: 'x' })).status).toBe(404);
    }
  });

  it('imzosiz ID bilan birovning kartasi o\'zgarmaydi', async () => {
    calls.length = 0;
    expect((await call('POST', '/aziza/chat', { message: '14 haftalikman' })).status).toBe(200);
    expect(calls.some((c) => /UPDATE/.test(c.sql) || c.params?.includes('777'))).toBe(false);
  });
});
