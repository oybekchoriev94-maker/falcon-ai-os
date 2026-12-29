import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { savePhotos, readPhotos, deletePhotos, decodeJpeg } from '../backend/services/staff-face-photos.js';

const jpeg = (fill) => 'data:image/jpeg;base64,'
  + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, fill)]).toString('base64');

describe('xodim yuz rasmlari', () => {
  let cwd, dir;
  beforeEach(() => { cwd = process.cwd; dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yuz-')); process.cwd = () => dir; });
  afterEach(() => { process.cwd = cwd; fs.rmSync(dir, { recursive: true, force: true }); });

  it('uchta rasmni saqlaydi va faqat shu xodimnikini qaytaradi', () => {
    const url = savePhotos('default', 5, [jpeg(1), jpeg(2), jpeg(3), jpeg(4)]);
    savePhotos('default', 55, [jpeg(9)]);
    expect(url).toMatch(/^\/uploads\/faces\/default\/staff_5_\d+_1\.jpg$/);
    expect(readPhotos('default', 5, url).map((b) => b[10])).toEqual([1, 2, 3]);
    expect(readPhotos('default', 55, url)).toEqual([]);
  });

  it('eski bitta rasmli kiritishni ham o\'qiydi', () => {
    const d = path.join(dir, 'public/uploads/faces/default');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'staff_7_100.jpg'), 'x');
    expect(readPhotos('default', 7, '/uploads/faces/default/staff_7_100.jpg')).toHaveLength(1);
  });

  it('JPEG bo\'lmagan ma\'lumot va yo\'l hiylasi o\'tmaydi', () => {
    expect(decodeJpeg('data:image/png;base64,' + Buffer.alloc(3000).toString('base64'))).toBeNull();
    expect(savePhotos('default', 5, ['salom', null])).toBeNull();
    expect(() => savePhotos('../x', 5, [jpeg(1)])).toThrow();
    expect(readPhotos('default', 5, '/uploads/faces/default/../../staff_5_1.jpg.exe')).toEqual([]);
  });

  it('tozalaganda faqat shu xodimning rasmlari o\'chadi', () => {
    const a = savePhotos('default', 5, [jpeg(1)]); const b = savePhotos('default', 55, [jpeg(2)]);
    deletePhotos('default', 5);
    expect(readPhotos('default', 5, a)).toEqual([]);
    expect(readPhotos('default', 55, b)).toHaveLength(1);
  });
});
