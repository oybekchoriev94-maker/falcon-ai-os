import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Proxy'da yo'q yo'l Next.js'ga ketib 404 beradi: yuklangan QR/logo ochilmasdi.
describe.each(['Caddyfile', 'Caddyfile.local'])('%s: yuklangan rasmlar', (file) => {
  const routes = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim().startsWith('@tma path'));

  it('QR, logotip va shifokor rasmi ilovaga boradi', () => {
    expect(routes.length).toBeGreaterThan(0);
    for (const line of routes) {
      for (const p of ['/uploads/payment-qr/*', '/uploads/logos/*', '/uploads/doctors/*']) {
        expect(line).toContain(p);
      }
    }
  });

  it('xodim yuzlari ochilmaydi', () => {
    for (const line of routes) {
      expect(line).not.toMatch(/\/uploads\/\*|\/uploads\/faces/);
    }
  });
});
