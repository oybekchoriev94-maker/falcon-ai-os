/**
 * Login va vaqtinchalik parol yasash — klinika sozlamalaridagi
 * "Shifokor loginlari" bo'limi va scripts/bulk-doctor-logins.js uchun umumiy.
 */
import crypto from 'node:crypto';

/** O'zbek lotin harflarini login uchun yaroqli ko'rinishga keltiradi */
export function toLogin(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/['`ʻʼ‘’]/g, '')
    .replace(/[àáâã]/g, 'a').replace(/[èéê]/g, 'e')
    .replace(/[ìí]/g, 'i').replace(/[òóô]/g, 'o').replace(/[ùú]/g, 'u')
    .replace(/ç/g, 'ch').replace(/ş/g, 'sh').replace(/ğ/g, 'g')
    .replace(/[^a-z0-9]/g, '');
}

/** O'qish oson parol: chalkash belgilar (l, 1, o, 0) ishlatilmaydi */
export function randomPassword() {
  const abc = 'abcdefghijkmnpqrstuvwxyz';
  const NUM = '23456789';
  const pick = (s) => s[crypto.randomInt(s.length)];
  return [
    pick(abc.toUpperCase()),
    ...Array.from({ length: 5 }, () => pick(abc)),
    ...Array.from({ length: 3 }, () => pick(NUM)),
  ].join('');
}

/** Login qoidasi: 3–32 belgi, kichik lotin harf, raqam, nuqta, chiziqcha */
export const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

/**
 * Login band emasligini tekshiradi. `users` va `doctors` ikkalasi ham
 * tekshiriladi: /auth/login avval `users` ni qidiradi, shuning uchun
 * bir xil nomli xodim shifokor loginini "yopib qo'yardi".
 * `query` — RLS'dan tashqari (barcha klinikalar bo'yicha) so'rov funksiyasi.
 */
export async function isLoginTaken(query, login, exceptDoctorId = null) {
  const row = await query(
    `SELECT 1 FROM users WHERE lower(username) = lower($1)
     UNION ALL
     SELECT 1 FROM doctors WHERE lower(username) = lower($1) AND ($2::uuid IS NULL OR id <> $2::uuid)
     LIMIT 1`,
    [login, exceptDoctorId]
  );
  return !!row;
}

/** Familiyadan bo'sh login yasaydi: qurbonov, qurbonov2, ... */
export async function suggestLogin(query, doctor) {
  const base = toLogin(doctor.last_name) || toLogin(doctor.first_name) || 'shifokor';
  let login = base.length >= 3 ? base : `${base}dr`;
  let n = 1;
  while (await isLoginTaken(query, login, doctor.id)) login = `${base}${++n}`;
  return login;
}
