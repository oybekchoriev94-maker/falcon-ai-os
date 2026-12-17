import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getTenantDbContext } from '../backend/request-tenant-context.js';

let store;
let dir;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-test-'));
  process.env.VOICE_DIR = dir;
  store = await import('../backend/services/voice-store.js');
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

function fakePool() {
  const calls = [];
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql: sql.trim().split(/\s+/)[0], ctx: getTenantDbContext(), params });
      return { rows: [], rowCount: 1 };
    },
  };
}

describe('voice-store tenant konteksti', () => {
  it('saveRecording, markTranscribed va markFailed tenant kontekstida ishlaydi', async () => {
    const pool = fakePool();
    const rec = await store.saveRecording(pool, {
      tenantId: 'tenant-a', userId: 'u1', source: 'test', buffer: Buffer.from('abc'), mime: 'audio/webm',
    });
    expect(rec?.id).toBeTruthy();
    // chaqiruvchi kontekstdan tashqarida (fetch'dan keyingi holat): kontekst bo'sh
    expect(getTenantDbContext()).toBeNull();
    await store.markTranscribed(pool, rec.id, 'matn');
    const rec2 = await store.saveRecording(pool, {
      tenantId: 'tenant-a', userId: 'u1', source: 'test', buffer: Buffer.from('abc'), mime: 'audio/webm',
    });
    await store.markFailed(pool, rec2.id, 'xato');
    expect(pool.calls.map((c) => [c.sql, c.ctx])).toEqual([
      ['INSERT', 'tenant-a'], ['UPDATE', 'tenant-a'], ['INSERT', 'tenant-a'], ['UPDATE', 'tenant-a'],
    ]);
  });

  it('noma\'lum yozuv yoki id yo\'q bo\'lsa yiqilmaydi', async () => {
    const pool = fakePool();
    await store.markTranscribed(pool, null, 'x');
    await store.markFailed(pool, undefined, 'x');
    expect(pool.calls).toHaveLength(0);
    await store.markTranscribed(pool, 'no-such-id', 'x');
    expect(pool.calls).toHaveLength(1);
  });

  it('yangilanmagan yozuv ogohlantirish beradi (jim yutilmaydi)', async () => {
    const warns = [];
    const orig = console.warn;
    console.warn = (...a) => warns.push(a.join(' '));
    try {
      const pool = { query: async () => ({ rows: [], rowCount: 0 }) };
      const rec = await store.saveRecording({ query: async () => ({ rows: [], rowCount: 1 }) }, {
        tenantId: 'tenant-b', userId: 'u', source: 'test', buffer: Buffer.from('z'), mime: 'audio/webm',
      });
      await store.markTranscribed(pool, rec.id, 'm');
    } finally { console.warn = orig; }
    expect(warns.some((w) => w.includes('yozuv yangilanmadi'))).toBe(true);
  });
});
