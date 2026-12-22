import { describe, expect, it, vi } from 'vitest';
import {
  buildDigestAuthorization, DvrSnapshotError, fetchDvrSnapshot, isPrivateIPv4, parseDigestChallenge,
} from '../backend/services/dvr-snapshot.js';

describe('isPrivateIPv4 — SSRF himoyasi', () => {
  it.each(['192.168.100.103', '10.0.0.5', '172.16.0.1', '172.31.255.254'])('%s — ichki', (ip) => {
    expect(isPrivateIPv4(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '172.32.0.1', '127.0.0.1', '169.254.169.254', '192.168.1.256', 'example.com', '', null])(
    '%s — rad etiladi', (ip) => { expect(isPrivateIPv4(ip)).toBe(false); }
  );
});

describe('Digest autentifikatsiya', () => {
  it('RFC 2617 rasmiy misoli: response 6629fae49393a05397450978507c4ef1', () => {
    const challenge = parseDigestChallenge(
      'Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"'
    );
    const header = buildDigestAuthorization({
      user: 'Mufasa', password: 'Circle Of Life', method: 'GET', uri: '/dir/index.html',
      challenge, nc: '00000001', cnonce: '0a4f113b',
    });
    expect(header).toContain('response="6629fae49393a05397450978507c4ef1"');
    expect(header).toContain('qop=auth');
    expect(header).toContain('opaque="5ccc069c403ebaf9f0171e9517f40e41"');
  });

  it('qop bo\'lmasa eski (RFC 2069) hisob ishlatiladi', () => {
    const header = buildDigestAuthorization({
      user: 'u', password: 'p', method: 'GET', uri: '/x',
      challenge: { realm: 'r', nonce: 'n' },
    });
    expect(header).not.toContain('qop=');
    expect(header).toMatch(/response="[0-9a-f]{32}"/);
  });
});

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3]);
const resp = (status, { headers = {}, body = Buffer.alloc(0) } = {}) => ({
  status, ok: status >= 200 && status < 300,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
});

describe('fetchDvrSnapshot', () => {
  const base = { host: '192.168.100.103', channel: 9, user: 'admin', password: 'x' };

  it('401 -> Digest bilan qayta urinadi va JPEG qaytaradi', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(resp(401, { headers: { 'www-authenticate': 'Digest realm="DS", nonce="abc", qop="auth"' } }))
      .mockResolvedValueOnce(resp(200, { body: JPEG }));
    const buf = await fetchDvrSnapshot({ ...base, fetchImpl });
    expect(buf.equals(JPEG)).toBe(true);
    expect(fetchImpl.mock.calls[0][0]).toBe('http://192.168.100.103/ISAPI/Streaming/channels/901/picture');
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toMatch(/^Digest username="admin"/);
  });

  it('noto\'g\'ri parol (ikkinchi 401) — DVR_AUTH', async () => {
    const ch = { headers: { 'www-authenticate': 'Digest realm="DS", nonce="abc", qop="auth"' } };
    const fetchImpl = vi.fn().mockResolvedValue(resp(401, ch));
    await expect(fetchDvrSnapshot({ ...base, fetchImpl })).rejects.toMatchObject({ code: 'DVR_AUTH' });
  });

  it('tashqi manzilga umuman so\'rov yubormaydi', async () => {
    const fetchImpl = vi.fn();
    await expect(fetchDvrSnapshot({ ...base, host: '8.8.8.8', fetchImpl }))
      .rejects.toMatchObject({ code: 'DVR_HOST_INVALID', status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('JPEG bo\'lmagan javob rad etiladi', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(resp(200, { body: Buffer.from('<html>') }));
    await expect(fetchDvrSnapshot({ ...base, fetchImpl })).rejects.toMatchObject({ code: 'DVR_BAD_IMAGE' });
  });

  it('tarmoq xatosi — DVR_UNREACHABLE (504)', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const err = await fetchDvrSnapshot({ ...base, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(DvrSnapshotError);
    expect(err).toMatchObject({ code: 'DVR_UNREACHABLE', status: 504 });
  });

  it('kanal chegarasi: 0 va 257 rad etiladi', async () => {
    const fetchImpl = vi.fn();
    await expect(fetchDvrSnapshot({ ...base, channel: 0, fetchImpl })).rejects.toMatchObject({ code: 'DVR_CHANNEL_INVALID' });
    await expect(fetchDvrSnapshot({ ...base, channel: 257, fetchImpl })).rejects.toMatchObject({ code: 'DVR_CHANNEL_INVALID' });
  });
});
