// LOCAL_ONLY=true bo'lsa bemor matni hech qachon bulutga (Groq) chiqmasligi shart.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const ENV_KEYS = ['LOCAL_ONLY', 'LLM_LOCAL', 'GROQ_API_KEY', 'OLLAMA_URL', 'LLM_LOCAL_TIMEOUT_FACTOR'];

describe('ai/core/tools — lokal LLM maxfiyligi', () => {
  const saved = {};
  let calls;

  beforeEach(() => {
    for (const k of ENV_KEYS) saved[k] = process.env[k];
    process.env.LOCAL_ONLY = 'true';
    delete process.env.LLM_LOCAL;
    process.env.GROQ_API_KEY = 'test-key-not-real';
    process.env.OLLAMA_URL = 'http://ollama.invalid:11434';
    calls = [];
    vi.resetModules();
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    vi.unstubAllGlobals();
  });

  it('lokal Ollama yiqilsa bulutga (Groq) o\'tmaydi va aniq xato qaytaradi', async () => {
    vi.stubGlobal('fetch', async (url) => {
      calls.push(String(url));
      if (String(url).includes('ollama.invalid')) throw new Error('connect ECONNREFUSED');
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{}' } }] }) };
    });
    const { llmJson } = await import('../ai/core/tools.js');
    await expect(llmJson('tizim', 'matn')).rejects.toThrow(/LOCAL_ONLY/);
    expect(calls.some((u) => u.includes('groq.com'))).toBe(false);
  });

  it('Ollama\'ga temperature va max_tokens yuqori darajada yuboriladi (options emas)', async () => {
    let sent = null;
    vi.stubGlobal('fetch', async (url, init) => {
      sent = JSON.parse(init.body);
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"a":1}' } }] }) };
    });
    const { llmJson } = await import('../ai/core/tools.js');
    const out = await llmJson('tizim', 'matn', { temperature: 0.1, maxTokens: 321 });
    expect(out).toEqual({ a: 1 });
    expect(sent.temperature).toBe(0.1);
    expect(sent.max_tokens).toBe(321);
    expect(sent.options).toBeUndefined();
  });
});
