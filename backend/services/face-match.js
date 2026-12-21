// ============================================================
// Mini-app yuz tanish: serverdagi solishtirish va tiriklik qoidalari.
//
// Telefon (face-api) har kadr uchun 128 sonli "iz" (descriptor) va bosh burilishi
// (yaw) yuboradi. Server:
//   1) enrollment: bir nechta izning o'zaro mosligini tekshirib saqlaydi;
//   2) check-in: BIR MARTALIK topshiriq (challenge) ichida kelgan kadrlarni
//      saqlangan izlarga solishtiradi va bosh burilishi bo'lganini talab qiladi.
// Izlar hech qachon API orqali qaytarilmaydi.
//
// CHEKLOV: tahlil telefonda bajariladi. Bu "boshqa odam sizning o'rningizda
// bosa olmaydi" (buddy-punching) ga qarshi himoya; maxsus tayyorlangan soxta
// mijoz + xodimning surati bo'lsa — to'liq himoya EMAS (sertifikatlangan
// anti-spoofing emas).
// ============================================================
import { randomUUID } from 'node:crypto';

export const DESCRIPTOR_LENGTH = 128;
export const MATCH_THRESHOLD = 0.5;          // frontal kadr: evklid masofa <= 0.5
export const MATCH_THRESHOLD_TURNED = 0.6;   // burilgan yuz uchun yumshoqroq
export const ENROLL_CONSISTENCY = 0.45;      // enrollment izlari o'zaro shu masofadan yaqin
export const MIN_ENROLL_DESCRIPTORS = 3;
export const MAX_ENROLL_DESCRIPTORS = 8;
export const MIN_VERIFY_FRAMES = 4;
export const MAX_VERIFY_FRAMES = 12;
export const FRONTAL_YAW = 0.2;              // |yaw| shundan kichik = to'g'ri qaragan
export const MIN_YAW_RANGE = 0.3 ;           // kadrlar bo'yicha yaw farqi (bosh burilgan)
export const MIN_FRONTAL_MATCHES = 2;
export const CHALLENGE_TTL_MS = 2 * 60_000;

export function isDescriptor(d) {
  return Array.isArray(d) && d.length === DESCRIPTOR_LENGTH && d.every((v) => Number.isFinite(v) && Math.abs(v) < 10);
}

export function distance(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
  return Math.sqrt(s);
}

/** Enrollment: izlar yaroqli va bir odamniki ekanini tekshiradi. */
export function validateEnrollment(descriptors) {
  if (!Array.isArray(descriptors) || descriptors.length < MIN_ENROLL_DESCRIPTORS) {
    return { ok: false, error: `Kamida ${MIN_ENROLL_DESCRIPTORS} ta yuz kadri kerak` };
  }
  if (descriptors.length > MAX_ENROLL_DESCRIPTORS) return { ok: false, error: 'Kadrlar soni ortiqcha' };
  if (!descriptors.every(isDescriptor)) return { ok: false, error: 'Yuz ma\'lumoti yaroqsiz' };
  for (let i = 0; i < descriptors.length; i++) {
    for (let j = i + 1; j < descriptors.length; j++) {
      if (distance(descriptors[i], descriptors[j]) > ENROLL_CONSISTENCY) {
        return { ok: false, error: 'Kadrlar bir-biriga mos kelmadi. Yorug\'roq joyda, faqat o\'zingiz turib qayta urinib ko\'ring.' };
      }
    }
  }
  return { ok: true };
}

/**
 * Check-in kadrlarini tekshiradi.
 * frames: [{descriptor:number[128], yaw:number}]
 */
export function verifyFrames(templates, frames) {
  if (!Array.isArray(templates) || !templates.length || !templates.every(isDescriptor)) {
    return { ok: false, code: 'FACE_NOT_ENROLLED', error: 'Avval yuzingizni ro\'yxatdan o\'tkazing' };
  }
  if (!Array.isArray(frames) || frames.length < MIN_VERIFY_FRAMES || frames.length > MAX_VERIFY_FRAMES) {
    return { ok: false, code: 'FACE_FRAMES', error: 'Yuz kadrlari yetarli emas' };
  }
  if (!frames.every((f) => f && isDescriptor(f.descriptor) && Number.isFinite(f.yaw) && Math.abs(f.yaw) < 3)) {
    return { ok: false, code: 'FACE_FRAMES', error: 'Yuz ma\'lumoti yaroqsiz' };
  }

  const yaws = frames.map((f) => f.yaw);
  const yawRange = Math.max(...yaws) - Math.min(...yaws);
  if (yawRange < MIN_YAW_RANGE) {
    return { ok: false, code: 'LIVENESS_FAILED', error: 'Tiriklik tasdiqlanmadi: boshingizni sekin chapga-o\'ngga buring' };
  }

  let frontalMatches = 0;
  let distSum = 0;
  for (const f of frames) {
    const best = Math.min(...templates.map((t) => distance(t, f.descriptor)));
    distSum += best;
    const frontal = Math.abs(f.yaw) <= FRONTAL_YAW;
    if (best > (frontal ? MATCH_THRESHOLD : MATCH_THRESHOLD_TURNED)) {
      return { ok: false, code: 'FACE_MISMATCH', error: 'Yuz ro\'yxatdagi xodimga mos kelmadi' };
    }
    if (frontal) frontalMatches++;
  }
  if (frontalMatches < MIN_FRONTAL_MATCHES) {
    return { ok: false, code: 'FACE_FRAMES', error: 'Yuzingizni kameraga to\'g\'ri tutib turing' };
  }
  const avg = distSum / frames.length;
  return { ok: true, confidence: Math.max(0, Math.min(1, 1 - avg)), yawRange, frameCount: frames.length };
}

// ---- Bir martalik topshiriq (qayta yuborishdan himoya) ----
const challenges = new Map();

function sweep(now) {
  for (const [id, c] of challenges) if (c.expires <= now) challenges.delete(id);
}

export function issueChallenge(staffId, now = Date.now()) {
  sweep(now);
  const id = randomUUID();
  challenges.set(id, { staffId: String(staffId), expires: now + CHALLENGE_TTL_MS });
  return { challenge_id: id, expires_in_seconds: CHALLENGE_TTL_MS / 1000 };
}

/** Topshiriqni bir marta ishlatadi; mos kelmasa/eskirsa false. */
export function consumeChallenge(id, staffId, now = Date.now()) {
  const c = challenges.get(String(id));
  if (!c) return false;
  challenges.delete(String(id));
  return c.staffId === String(staffId) && c.expires > now;
}
