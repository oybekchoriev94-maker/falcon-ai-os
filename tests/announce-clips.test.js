// Tayyor ovoz bo'laklari: navbat chaqiruvi jonli sintezsiz chalinadi.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  numberToUz, clipNameForCode, clipText, allClipNames, loadClips, saveClip, hasClip,
} from '../backend/services/announce-clips.js';

const wav = (fill) => Buffer.concat([Buffer.alloc(44), Buffer.alloc(10, fill)]);

describe('announce-clips', () => {
  let dir;
  beforeAll(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'clips-')); });
  afterAll(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it("sonni o'zbekcha so'z bilan yozadi", () => {
    expect(numberToUz(1)).toBe('bir');
    expect(numberToUz(12)).toBe("o'n ikki");
    expect(numberToUz(40)).toBe('qirq');
    expect(numberToUz(100)).toBe('bir yuz');
    expect(numberToUz(105)).toBe('bir yuz besh');
  });

  it("navbat raqami o'z bo'lagiga, qolgan kodlar umumiy bo'lakka tushadi", () => {
    expect(clipNameForCode('N7')).toBe('navbat-7');
    expect(clipNameForCode('N500')).toBe('umumiy');
    expect(clipNameForCode('K3X9QZ')).toBe('umumiy');
    expect(clipNameForCode(undefined)).toBe('umumiy');
  });

  it("bo'lak matnida bemor ismi yo'q", () => {
    expect(clipText('navbat-12')).toBe("Diqqat! Navbat raqami o'n ikki. Qabulga marhamat.");
    expect(clipText('umumiy')).toBe('Diqqat! Navbatdagi bemor, qabulga marhamat.');
    expect(allClipNames()).toHaveLength(101);
  });

  it("bo'lak yo'q bo'lsa umumiyga o'tadi; u ham bo'lmasa bo'sh", async () => {
    expect(await loadClips(['N1'], dir)).toEqual([]);
    await saveClip('umumiy', wav(1), dir);
    await saveClip('navbat-2', wav(2), dir);
    expect(await hasClip('navbat-2', dir)).toBe(true);
    expect(await hasClip('navbat-1', dir)).toBe(false);
    const out = await loadClips(['N2', 'N1'], dir);
    expect(out.map((b) => b[44])).toEqual([2, 1]);
  });

  it("bir xil bo'lak ketma-ket ikki marta chalinmaydi", async () => {
    expect(await loadClips(['ABC123', 'DEF456'], dir)).toHaveLength(1);
  });
});
