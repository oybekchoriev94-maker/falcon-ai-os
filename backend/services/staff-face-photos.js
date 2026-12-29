// Xodim Telegram Mini App orqali kiritgan yuz rasmlari.
// Rasmlar faqat server diskida turadi (ochiq havolasi yo'q): ularni faqat
// klinikaning davomat kamerasi o'z qurilma tokeni bilan oladi.
import fs from 'node:fs';
import path from 'node:path';

const MAX_PHOTOS = 3;
const MAX_BYTES = 1_500_000;
const root = () => path.join(process.cwd(), 'public', 'uploads', 'faces');
const safe = (v) => /^[A-Za-z0-9_-]+$/.test(String(v));

function tenantDir(tenantId) {
  if (!safe(tenantId)) throw new Error('tenant nomi yaroqsiz');
  return path.join(root(), String(tenantId));
}

/** data URL -> JPEG bufer; JPEG bo'lmasa yoki juda katta bo'lsa null. */
export function decodeJpeg(image) {
  if (typeof image !== 'string') return null;
  const buf = Buffer.from(image.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  const isJpeg = buf.length > 1000 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  return isJpeg && buf.length <= MAX_BYTES ? buf : null;
}

/** Rasmlarni yozadi, birinchisining (to'g'ridan olingan) manzilini qaytaradi. */
export function savePhotos(tenantId, staffId, images, now = Date.now()) {
  if (!safe(staffId)) throw new Error('xodim raqami yaroqsiz');
  const buffers = images.slice(0, MAX_PHOTOS).map(decodeJpeg).filter(Boolean);
  if (!buffers.length) return null;
  const dir = tenantDir(tenantId);
  fs.mkdirSync(dir, { recursive: true });
  const names = buffers.map((buf, i) => {
    const name = `staff_${staffId}_${now}_${i + 1}.jpg`;
    fs.writeFileSync(path.join(dir, name), buf);
    return name;
  });
  return `/uploads/faces/${tenantId}/${names[0]}`;
}

/** Xodimning oxirgi kiritishdagi rasmlari (Buffer[]). */
export function readPhotos(tenantId, staffId, photoUrl) {
  // Eski kiritishlar bitta rasm edi: staff_<id>_<vaqt>.jpg
  const m = /\/staff_([A-Za-z0-9-]+)_(\d+)(?:_\d+)?\.jpg$/.exec(photoUrl || '');
  if (!m || m[1] !== String(staffId)) return [];
  const dir = tenantDir(tenantId);
  if (!fs.existsSync(dir)) return [];
  const re = new RegExp(`^staff_${m[1]}_${m[2]}(_\\d+)?\\.jpg$`);
  return fs.readdirSync(dir).filter((f) => re.test(f)).sort().slice(0, MAX_PHOTOS)
    .map((f) => fs.readFileSync(path.join(dir, f)));
}

export function deletePhotos(tenantId, staffId) {
  if (!safe(staffId)) return;
  const dir = tenantDir(tenantId);
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (f.startsWith(`staff_${staffId}_`)) fs.unlinkSync(path.join(dir, f));
  }
}
