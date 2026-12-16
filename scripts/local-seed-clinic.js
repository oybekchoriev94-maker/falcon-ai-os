/**
 * BO'SH bazada klinikani sozlash (lokal rejim, eski ma'lumotsiz boshlash).
 *
 * MUAMMO: Oqtosh xizmatlari/shifokorlari migratsiyalari (033, 054, 057) klinikani
 * NOMI bo'yicha qidiradi va topmasa o'tkazib yuboradi. Toza bazada faqat
 * "Default Clinic" bor, shuning uchun bu ma'lumotlar yuklanmaydi.
 *
 * NIMA QILADI:
 *   1. "default" tenantni klinika nomiga o'zgartiradi (boshlang'ich foydalanuvchilar
 *      — ceo, admin, receptionist, doctor — shu tenantda yaratilgan, shuning uchun
 *      ular shu klinikaga tegishli bo'lib qoladi).
 *   2. 033, 054, 057 migratsiyalarining `up` qismini qayta ishga tushiradi.
 *      Ular idempotent (mavjudini yangilaydi, dublikat yaratmaydi).
 *
 * ISHLATISH (loyiha papkasidan, tizim ishga tushgandan KEYIN):
 *   docker compose run --rm db-bootstrap node scripts/local-seed-clinic.js --name "Oqtosh Klinikasi"
 *
 * Boshqa klinika uchun --name ni o'zgartiring: Oqtosh ma'lumotlari faqat nomi
 * "Oqtosh Klinikasi" bo'lganda yuklanadi, boshqa nomda faqat nom o'zgaradi.
 * Qayta ishga tushirish xavfsiz.
 */
import 'dotenv/config';
import knex from 'knex';
import knexConfig from '../knexfile.js';

const args = process.argv.slice(2);
const i = args.indexOf('--name');
const name = i >= 0 ? args[i + 1] : null;
if (!name) {
  console.error('XATO: --name kerak (masalan: --name "Oqtosh Klinikasi")');
  process.exit(1);
}

const MIGRATIONS = [
  '033_oqtosh_doctors_services.js',
  '054_digimed_oqtosh_services_and_wards.js',
  '057_clinic_bot_profile_settings.js',
];

const env = process.env.NODE_ENV || 'development';
const db = knex(knexConfig[env]);

try {
  const tenant = await db('tenants').where({ id: 'default' }).orWhereRaw('lower(name) = lower(?)', [name]).first('id', 'name');
  if (!tenant) throw new Error('"default" klinika topilmadi — tizim hech bo\'lmasa bir marta ishga tushganmi?');

  const isOqtosh = name.trim().toLowerCase() === 'oqtosh klinikasi';
  const patch = { name, short_name: name };
  if (isOqtosh) patch.code = 'oqtosh'; // 057 klinikani shu kod bilan qidiradi
  await db('tenants').where({ id: tenant.id }).update(patch);
  console.log(`[clinic] "${tenant.name}" -> "${name}"`);

  if (isOqtosh) {
    for (const file of MIGRATIONS) {
      const mod = await import(new URL(`../migrations/${file}`, import.meta.url));
      await mod.up(db);
      console.log(`[clinic] ${file} — bajarildi`);
    }
  } else {
    console.log('[clinic] Oqtosh ma\'lumotlari o\'tkazib yuborildi (nom "Oqtosh Klinikasi" emas)');
  }
  console.log('\nTayyor. Sozlamalar → Klinika profili sahifasida manzil/telefonni to\'ldiring.');
} catch (e) {
  console.error('XATO:', e.message);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
