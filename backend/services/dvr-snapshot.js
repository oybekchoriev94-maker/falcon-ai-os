// ============================================================
// Hikvision DVR dan bitta JPEG kadr olish (ISAPI, HTTP Digest).
//
// Nazorat paneli "jonli ko'rinish" uchun: kadr so'rov bo'yicha olinadi
// va HECH QAYERDA SAQLANMAYDI. Faqat klinika ichki tarmog'idagi
// (private IPv4) qurilmalarga ulanadi — SSRF'dan himoya.
// ============================================================
import { createHash, randomBytes } from 'node:crypto';

const MAX_BYTES = 3 * 1024 * 1024;

const md5 = (s) => createHash('md5').update(s).digest('hex');

/** Faqat ichki tarmoq manzillari: 10/8, 172.16/12, 192.168/16 */
export function isPrivateIPv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(host || ''));
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n > 255)) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** `Digest realm="x", nonce="y", qop="auth"` -> { realm, nonce, qop, ... } */
export function parseDigestChallenge(header) {
  const out = {};
  const body = String(header || '').replace(/^\s*Digest\s+/i, '');
  for (const m of body.matchAll(/(\w+)=(?:"([^"]*)"|([^\s,]+))/g)) {
    out[m[1].toLowerCase()] = m[2] ?? m[3];
  }
  return out;
}

/** RFC 2617 (MD5, qop=auth) Authorization sarlavhasi */
export function buildDigestAuthorization({
  user, password, method, uri, challenge, nc = '00000001', cnonce = randomBytes(8).toString('hex'),
}) {
  const ha1 = md5(`${user}:${challenge.realm}:${password}`);
  const ha2 = md5(`${method}:${uri}`);
  const useQop = /(^|,)\s*auth\s*(,|$)/.test(challenge.qop || '');
  const response = useQop
    ? md5(`${ha1}:${challenge.nonce}:${nc}:${cnonce}:auth:${ha2}`)
    : md5(`${ha1}:${challenge.nonce}:${ha2}`);
  const parts = [
    `username="${user}"`, `realm="${challenge.realm}"`, `nonce="${challenge.nonce}"`,
    `uri="${uri}"`, `response="${response}"`,
  ];
  if (challenge.opaque) parts.push(`opaque="${challenge.opaque}"`);
  if (useQop) parts.push('qop=auth', `nc=${nc}`, `cnonce="${cnonce}"`);
  return `Digest ${parts.join(', ')}`;
}

export class DvrSnapshotError extends Error {
  constructor(message, code, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * @returns {Promise<Buffer>} JPEG baytlari
 */
export async function fetchDvrSnapshot({
  host, channel, user, password, timeoutMs = 6000, fetchImpl = fetch,
}) {
  if (!isPrivateIPv4(host)) {
    throw new DvrSnapshotError('DVR manzili ichki tarmoqda emas', 'DVR_HOST_INVALID', 400);
  }
  if (!Number.isInteger(channel) || channel < 1 || channel > 256) {
    throw new DvrSnapshotError('Kanal raqami yaroqsiz', 'DVR_CHANNEL_INVALID', 400);
  }
  const uri = `/ISAPI/Streaming/channels/${channel}01/picture`;
  const url = `http://${host}${uri}`;
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    let res = await fetchImpl(url, { signal });
    if (res.status === 401) {
      const challenge = parseDigestChallenge(res.headers.get('www-authenticate'));
      if (!challenge.nonce) throw new DvrSnapshotError('DVR autentifikatsiyasi qo\'llab-quvvatlanmaydi', 'DVR_AUTH', 502);
      await res.arrayBuffer().catch(() => {});
      res = await fetchImpl(url, {
        signal,
        headers: { Authorization: buildDigestAuthorization({ user, password, method: 'GET', uri, challenge }) },
      });
    }
    if (res.status === 401) throw new DvrSnapshotError('DVR login/paroli noto\'g\'ri', 'DVR_AUTH', 502);
    if (!res.ok) throw new DvrSnapshotError(`DVR javobi: HTTP ${res.status}`, 'DVR_HTTP', 502);

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_BYTES) {
      throw new DvrSnapshotError('DVR kadri yaroqsiz o\'lchamda', 'DVR_BAD_IMAGE', 502);
    }
    if (buf[0] !== 0xff || buf[1] !== 0xd8) {
      throw new DvrSnapshotError('DVR JPEG qaytarmadi', 'DVR_BAD_IMAGE', 502);
    }
    return buf;
  } catch (e) {
    if (e instanceof DvrSnapshotError) throw e;
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new DvrSnapshotError(
      timedOut ? 'DVR javob bermadi (timeout)' : 'DVR ga ulanib bo\'lmadi',
      timedOut ? 'DVR_TIMEOUT' : 'DVR_UNREACHABLE',
      504,
    );
  }
}
