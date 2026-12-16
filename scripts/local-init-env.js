/**
 * Lokal (klinika serveri) rejimi uchun .env yaratadi.
 *
 * .env.local.example dagi `__GEN_*__` joylarni tasodifiy, xavfsiz qiymatlar bilan
 * to'ldiradi va manzilni (`__HOST__`) qo'yadi. Production tekshiruvi talab qiladigan
 * uzunlik/ko'rinish qoidalariga mos (backend/production-env.js).
 *
 * Node o'rnatmasdan, Docker orqali ishlatish (loyiha papkasidan):
 *   docker run --rm -v "${PWD}:/w" -w /w node:22-alpine node scripts/local-init-env.js --host 192.168.1.10
 * (Windows PowerShell'da `${PWD}`, Linux'da `$(pwd)`.)
 *
 * Bayroqlar:
 *   --host <IP yoki nom>  shu kompyuterning ichki IP'si (majburiy). Sinash uchun: localhost
 *   --force               mavjud .env ni .env.backup-<vaqt> ga ko'chirib, yangisini yozadi
 *
 * XAVFSIZLIK: yaratilgan parollar .env ga yoziladi va BIR MARTA ekranga chiqadi
 * (birinchi kirish uchun). .env ni Git'ga qo'shmang (.gitignore'da).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
};

const host = value('host');
if (!host || !/^[A-Za-z0-9.-]+$/.test(host)) {
  console.error('XATO: --host kerak (masalan: --host 192.168.1.10 yoki --host localhost)');
  process.exit(1);
}

const TEMPLATE = '.env.local.example';
const TARGET = '.env';
if (!fs.existsSync(TEMPLATE)) {
  console.error(`XATO: ${TEMPLATE} topilmadi — loyiha papkasidan ishga tushiring`);
  process.exit(1);
}
if (fs.existsSync(TARGET)) {
  if (!flag('force')) {
    console.error('XATO: .env allaqachon bor. Ustidan yozish uchun --force (eskisi .env.backup-* ga saqlanadi)');
    process.exit(1);
  }
  fs.copyFileSync(TARGET, `.env.backup-${Date.now()}`);
}

// O'qish oson, chalkash belgilarsiz (l, 1, O, 0, I) parol
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const password = (len = 14) =>
  Array.from({ length: len }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

const generators = {
  __GEN_HEX32__: () => crypto.randomBytes(16).toString('hex'), // 32 belgi, URL-safe
  __GEN_HEX64__: () => crypto.randomBytes(32).toString('hex'), // 64 belgi
  __GEN_PASS__: () => password(),
};

const shown = [];
const lines = fs.readFileSync(TEMPLATE, 'utf8').replace(/\r/g, '').split('\n').map((line) => {
  const m = line.match(/^([A-Z0-9_]+)=(__GEN_[A-Z0-9]+__)$/);
  if (!m) return line.replaceAll('__HOST__', host);
  const val = generators[m[2]]();
  if (m[2] === '__GEN_PASS__') shown.push([m[1], val]);
  return `${m[1]}=${val}`;
});

fs.writeFileSync(TARGET, lines.join('\n'), { mode: 0o600 });

console.log(`\n.env yaratildi (manzil: ${host}).\n`);
console.log('Birinchi kirish uchun parollar (faqat hozir ko\'rsatiladi, .env da ham bor):');
const names = {
  SEED_CEO_PASSWORD: 'ceo (direktor)',
  SEED_ADMIN_PASSWORD: 'admin',
  SEED_RECEPTION_PASSWORD: 'receptionist',
  SEED_DOCTOR_PASSWORD: 'doctor',
  ADMIN_PASSWORD: 'superadmin',
};
for (const [k, v] of shown) console.log(`  ${(names[k] || k).padEnd(18)} ${v}`);
console.log('\nKeyingi qadam: .env dagi WHISPER_URL (STT) va BACKUP_COPY_DIR (zaxira papkasi) ni tekshiring.\n');
