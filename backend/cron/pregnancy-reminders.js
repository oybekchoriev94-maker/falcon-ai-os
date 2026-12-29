// ============================================================
// Homiladorlik haftasiga qarab eslatma (Telegram).
//
//  - Faqat ayol mini app'da O'ZI yoqqan bo'lsa (telegram_users.aziza_reminders).
//  - Matn faqat shifokor tasdiqlagan bilim bazasidan; yozuv o'chirilgan
//    bo'lsa, eslatma ham ketmaydi.
//  - Kuniga ko'pi bilan bitta, 9:00–19:00 (Toshkent), har mavzu bir marta.
//  - Har xabarda "To'xtatish" tugmasi bor.
// ============================================================

import { unsafeQuery } from '../db.js';

const DAY = 86400000;
const LEAD_DAYS = 7; // muddatidan bir hafta oldin aytiladi, yozilishga ulguradi
const w = (weeks, days = 0) => weeks * 7 + days;

// Muddatlar bilim bazasidagi tasdiqlangan matnlardan olingan.
export const REMINDERS = [
  { kind: 'skrining_1', title: '1-skrining (', from: w(11), to: w(13, 6), name: '1-skrining' },
  { kind: 'skrining_2', title: '2-skrining (', from: w(18), to: w(21, 6), name: '2-skrining' },
  { kind: 'glyukoza', title: 'Glyukoza tolerantlik', from: w(24), to: w(28), name: 'Qand (glyukoza) testi' },
  { kind: 'skrining_3', title: '3-skrining (', from: w(30), to: w(34, 6), name: '3-skrining' },
  { kind: 'sumka', title: "Qachon tug'ruqxona", from: w(34), to: w(36, 6), name: "Tug'ruqxona sumkasini tayyorlash" },
];

/** @returns {number|null} oxirgi hayzdan o'tgan kunlar ("YYYY-MM-DD") */
export function gestationDays(lmp, today) {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lmp}T00:00:00Z`)) / DAY);
  return days >= 0 && days <= w(42) ? days : null;
}

export function dueReminders(days, sentKinds = []) {
  if (days == null) return [];
  return REMINDERS.filter((r) => days >= r.from - LEAD_DAYS && days <= r.to && !sentKinds.includes(r.kind));
}

export function reminderText(reminder, days, content) {
  const when = days < reminder.from ? 'vaqti yaqinlashdi' : 'vaqti keldi';
  return `🌸 Aziz onajon, homiladorlikning ${Math.floor(days / 7)}-haftasidasiz.\n\n`
    + `${reminder.name} ${when}.\n\n${content}\n\n`
    + "Qon ketsa, suv ketsa, kuchli og'riq bo'lsa yoki bola qimirlamasa, darhol 103 ga qo'ng'iroq qiling.";
}

const tashkent = (now) => {
  const [date, hour] = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).format(now).split(' ');
  return { date, hour: Number.parseInt(hour, 10) };
};

export async function tickPregnancyReminders({ now = new Date(), q = unsafeQuery.q, fetchImpl = fetch } = {}) {
  const token = process.env.TELEGRAM_TOKEN_PATIENT;
  const { date, hour } = tashkent(now);
  if (!token || hour < 9 || hour >= 19) return 0;

  // Tizim cron'i — barcha klinikalar bo'ylab ishlaydi (ataylab tenantsiz)
  const users = await q(
    `SELECT u.tenant_id, u.telegram_id, u.lmp_date::text AS lmp, t.code,
            ARRAY(SELECT l.kind::text FROM aziza_reminder_log l
                   WHERE l.tenant_id = u.tenant_id AND l.telegram_id = u.telegram_id
                     AND l.sent_at > NOW() - INTERVAL '200 days') AS sent
       FROM telegram_users u
       JOIN tenants t ON t.id = u.tenant_id AND t.status = 'active'
      WHERE u.aziza_reminders = true AND u.lmp_date > CURRENT_DATE - 295
        AND NOT EXISTS (SELECT 1 FROM aziza_reminder_log l
                         WHERE l.tenant_id = u.tenant_id AND l.telegram_id = u.telegram_id
                           AND l.sent_at > NOW() - INTERVAL '20 hours')
      LIMIT 200`
  );

  let sent = 0;
  for (const u of users) {
    const days = gestationDays(u.lmp, date);
    for (const reminder of dueReminders(days, u.sent || [])) {
      const [kb] = await q(
        `SELECT content FROM aziza_knowledge_base
          WHERE is_active = true AND title LIKE $1 AND (clinic_id IS NULL OR LOWER(clinic_id) = LOWER($2))
          LIMIT 1`,
        [`${reminder.title}%`, u.code]
      );
      if (!kb) continue;

      // Avval belgilanadi, keyin yuboriladi: xato bo'lsa ham ikki marta ketmaydi
      const [log] = await q(
        'INSERT INTO aziza_reminder_log (tenant_id, telegram_id, kind) VALUES ($1, $2, $3) RETURNING id',
        [u.tenant_id, u.telegram_id, reminder.kind]
      );
      const base = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
      const buttons = [
        ...(base.startsWith('https://')
          ? [[{ text: '📅 Qabulga yozilish', web_app: { url: `${base}/tma.html?clinic=${encodeURIComponent(u.code)}&tab=aziza` } }]]
          : []),
        [{ text: "🔕 Eslatmalarni to'xtatish", callback_data: 'aziza_stop' }],
      ];
      try {
        const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: u.telegram_id, text: reminderText(reminder, days, kb.content), reply_markup: { inline_keyboard: buttons },
          }),
          signal: AbortSignal.timeout(8000),
        });
        const data = await res.json();
        if (data.ok) sent += 1;
        else if (data.error_code === 403) { // botni bloklagan
          await q('UPDATE telegram_users SET aziza_reminders = false WHERE tenant_id = $1 AND telegram_id = $2', [u.tenant_id, u.telegram_id]);
        } else {
          console.warn('[AZIZA ESLATMA] Telegram:', data.description);
          await q('DELETE FROM aziza_reminder_log WHERE id = $1', [log.id]);
        }
      } catch (e) {
        // Javob kelmadi: xabar ketgan bo'lishi ham mumkin, shuning uchun takrorlanmaydi
        console.warn('[AZIZA ESLATMA]', e.message);
      }
      break; // kuniga bitta
    }
  }
  if (sent) console.log(`[AZIZA ESLATMA] ${sent} ta yuborildi`);
  return sent;
}
