import { describe, it, expect } from 'vitest';
import {
  validateEnrollment, verifyFrames, issueChallenge, consumeChallenge,
  distance, CHALLENGE_TTL_MS,
} from '../backend/services/face-match.js';

// Deterministik "yuz izi": asos + kichik shovqin (bir odam), boshqa asos = boshqa odam.
function rnd(seed) {
  let x = seed * 2654435761 % 4294967296;
  return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296 - 0.5; };
}
function vec(seed, noise = 0, k = 0) {
  const base = rnd(seed), jit = rnd(1000 + k);
  return Array.from({ length: 128 }, () => base() * 0.3 + jit() * noise);
}
const A = (k) => vec(1, 0.004, k);
const B = (k) => vec(2, 0.004, k);
const frames = (maker, yaws) => yaws.map((yaw, i) => ({ descriptor: maker(i), yaw }));

describe('face-match: enrollment', () => {
  it('bir odamning izlarini qabul qiladi', () => {
    expect(validateEnrollment([A(1), A(2), A(3), A(4), A(5)]).ok).toBe(true);
  });
  it('kam yoki yaroqsiz izlarni rad etadi', () => {
    expect(validateEnrollment([A(1), A(2)]).ok).toBe(false);
    expect(validateEnrollment([A(1), A(2), [1, 2, 3]]).ok).toBe(false);
    expect(validateEnrollment(null).ok).toBe(false);
  });
  it('turli odamlar aralashgan kadrlarni rad etadi', () => {
    expect(validateEnrollment([A(1), A(2), B(3)]).ok).toBe(false);
  });
  it('NaN/Infinity qiymatli izni rad etadi', () => {
    const bad = A(1); bad[5] = NaN;
    expect(validateEnrollment([A(1), A(2), bad]).ok).toBe(false);
  });
});

describe('face-match: check-in kadrlari', () => {
  const tpl = [A(10), A(11), A(12)];
  const good = frames(A, [0, -0.2, -0.3, 0.05, 0.25, 0.3, 0.02, 0.0]);

  it('o\'sha odam + bosh burilishi = ok', () => {
    const r = verifyFrames(tpl, good);
    expect(r.ok).toBe(true);
    expect(r.confidence).toBeGreaterThan(0.9);
    expect(r.yawRange).toBeCloseTo(0.6, 5);
  });
  it('boshqa odam rad etiladi (FACE_MISMATCH)', () => {
    const r = verifyFrames(tpl, frames(B, [0, -0.2, -0.3, 0.05, 0.25, 0.3, 0.02, 0.0]));
    expect(r.ok).toBe(false);
    expect(r.code).toBe('FACE_MISMATCH');
  });
  it('bosh burilmasa (statik rasm) rad etiladi (LIVENESS_FAILED)', () => {
    const r = verifyFrames(tpl, frames(A, [0, 0.02, -0.01, 0.03, 0.0, 0.01]));
    expect(r.ok).toBe(false);
    expect(r.code).toBe('LIVENESS_FAILED');
  });
  it('yuz ro\'yxatdan o\'tmagan bo\'lsa', () => {
    expect(verifyFrames(null, good).code).toBe('FACE_NOT_ENROLLED');
  });
  it('kadr soni kam/ko\'p yoki yaroqsiz bo\'lsa', () => {
    expect(verifyFrames(tpl, good.slice(0, 3)).code).toBe('FACE_FRAMES');
    expect(verifyFrames(tpl, [...good, ...good]).code).toBe('FACE_FRAMES');
    expect(verifyFrames(tpl, [...good.slice(0, 5), { descriptor: [1], yaw: 0 }]).code).toBe('FACE_FRAMES');
  });
  it('to\'g\'ri qaragan kadrlar yetmasa rad etiladi', () => {
    const r = verifyFrames(tpl, frames(A, [0.3, 0.35, -0.3, -0.35, 0.3]));
    expect(r.ok).toBe(false);
    expect(r.code).toBe('FACE_FRAMES');
  });
  it('distance simmetrik va o\'ziga 0', () => {
    expect(distance(A(1), A(1))).toBe(0);
    expect(distance(A(1), B(1))).toBeCloseTo(distance(B(1), A(1)), 10);
  });
});

describe('face-match: topshiriq (challenge)', () => {
  it('bir marta ishlatiladi', () => {
    const { challenge_id } = issueChallenge('s1');
    expect(consumeChallenge(challenge_id, 's1')).toBe(true);
    expect(consumeChallenge(challenge_id, 's1')).toBe(false);
  });
  it('boshqa xodim ishlata olmaydi', () => {
    const { challenge_id } = issueChallenge('s1');
    expect(consumeChallenge(challenge_id, 's2')).toBe(false);
  });
  it('muddati o\'tsa yaroqsiz', () => {
    const now = Date.now();
    const { challenge_id } = issueChallenge('s1', now);
    expect(consumeChallenge(challenge_id, 's1', now + CHALLENGE_TTL_MS + 1)).toBe(false);
  });
  it('noma\'lum id', () => {
    expect(consumeChallenge('yoq', 's1')).toBe(false);
  });
});
