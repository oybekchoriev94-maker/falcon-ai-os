import { describe, expect, it } from 'vitest';
import { buildCameraOverview } from '../backend/services/worker-control.js';

const NOW = new Date('2026-12-22T10:30:00.000Z');
const iso = (minAgo) => new Date(NOW.getTime() - minAgo * 60_000).toISOString();

const cameras = [
  { camera_id: 'dvr103-k08', zone_id: 'kirish-tashqi', display_name: 'Zinapoya', channel: 8, enabled: true, health: 'ok' },
  { camera_id: 'dvr103-k05', zone_id: 'oshxona', display_name: 'Oshxona', channel: 5, enabled: true, health: 'no_signal' },
  { camera_id: 'dvr104-k01', zone_id: 'palata', display_name: 'Palata', channel: 1, enabled: false },
  { camera_id: 'ipcam-84', zone_id: 'ofis', display_name: 'Ofis', channel: 1, enabled: true },
];

const node = (lastSeenMinAgo, extra = {}) => ({
  node_id: 'oqtosh-edge-01', status: 'active', software_version: '1.0.0',
  last_seen_at: iso(lastSeenMinAgo), cameras, ...extra,
});

describe('buildCameraOverview — node holati', () => {
  it('oxirgi aloqa 5 daqiqadan yangi bo\'lsa online', () => {
    const o = buildCameraOverview({ node: node(1), now: NOW });
    expect(o.node.online).toBe(true);
  });

  it('5 daqiqadan ortiq jim bo\'lsa offline', () => {
    const o = buildCameraOverview({ node: node(6), now: NOW });
    expect(o.node.online).toBe(false);
  });

  it('node umuman yo\'q bo\'lsa — node: null va bo\'sh ro\'yxatlar', () => {
    const o = buildCameraOverview({ node: null, now: NOW });
    expect(o.node).toBeNull();
    expect(o.cameras).toEqual([]);
    expect(o.zones).toEqual([]);
    expect(o.summary.cameras_total).toBe(0);
  });
});

describe('buildCameraOverview — kamera salomatligi', () => {
  it('online node: ok / no_signal / unknown; o\'chirilgan kamera disabled', () => {
    const o = buildCameraOverview({ node: node(1), now: NOW });
    const byId = Object.fromEntries(o.cameras.map((c) => [c.camera_id, c.health]));
    expect(byId['dvr103-k08']).toBe('ok');
    expect(byId['dvr103-k05']).toBe('no_signal');
    expect(byId['ipcam-84']).toBe('unknown'); // eski klient health yubormagan
    expect(byId['dvr104-k01']).toBe('disabled');
  });

  it('node offline bo\'lsa eski "ok" ga ishonilmaydi — unknown', () => {
    const o = buildCameraOverview({ node: node(30), now: NOW });
    const k08 = o.cameras.find((c) => c.camera_id === 'dvr103-k08');
    expect(k08.health).toBe('unknown');
  });

  it('viewable: yoqilgan va DVR manzili bor kamera', () => {
    const withHost = [
      { camera_id: 'a-cam-1', zone_id: 'kirish', enabled: true, source_host: '192.168.100.103', channel: 9 },
      { camera_id: 'b-cam-2', zone_id: 'kirish', enabled: true, channel: 15 }, // eski klient: manzil yo'q
      { camera_id: 'c-cam-3', zone_id: 'palata', enabled: false, source_host: '192.168.100.104', channel: 1 },
    ];
    const o = buildCameraOverview({ node: node(1, { cameras: withHost }), now: NOW });
    const v = Object.fromEntries(o.cameras.map((c) => [c.camera_id, c.viewable]));
    expect(v).toEqual({ 'a-cam-1': true, 'b-cam-2': false, 'c-cam-3': false });
  });

  it('summary faqat yoqilgan kameralarni sanaydi', () => {
    const o = buildCameraOverview({ node: node(1), now: NOW });
    expect(o.summary).toMatchObject({
      cameras_total: 4, cameras_enabled: 3, cameras_ok: 1, cameras_no_signal: 1, cameras_unknown: 1,
    });
  });
});

describe('buildCameraOverview — zonalar va soatlik chelaklar', () => {
  const cameraRows = [
    { camera_id: 'dvr103-k08', zone_id: 'kirish-tashqi', events: 5, last_event_at: iso(10) },
    { camera_id: 'dvr103-k05', zone_id: 'oshxona', events: 2, last_event_at: iso(200) },
  ];
  const hourlyRows = [
    { zone_id: 'kirish-tashqi', hour: '2026-12-22T10:00:00.000Z', count: 3 },
    { zone_id: 'kirish-tashqi', hour: '2026-12-22T09:00:00.000Z', count: 2 },
  ];

  it('zonalar hodisalar soni bo\'yicha saralanadi, oxirgi vaqt eng yangisi', () => {
    const o = buildCameraOverview({ node: node(1), cameraRows, hourlyRows, now: NOW });
    expect(o.zones.map((z) => z.zone_id).slice(0, 2)).toEqual(['kirish-tashqi', 'oshxona']);
    expect(o.zones[0].events).toBe(5);
    expect(o.summary.events).toBe(7);
    expect(o.zones[0].last_event_at).toBe(iso(10));
  });

  it('soatlik chelaklar: `hours` ta, eng eskisi birinchi, oxirgisi joriy soat', () => {
    const o = buildCameraOverview({ node: node(1), cameraRows, hourlyRows, now: NOW, hours: 24 });
    const z = o.zones.find((x) => x.zone_id === 'kirish-tashqi');
    expect(z.hourly).toHaveLength(24);
    expect(z.hourly[23].hour).toBe('2026-12-22T10:00:00.000Z');
    expect(z.hourly[23].count).toBe(3);
    expect(z.hourly[22].count).toBe(2);
    expect(z.hourly[0].count).toBe(0);
  });

  it('hodisasiz zona ham ro\'yxatda (kamera yoki qoida bor) — events 0', () => {
    const o = buildCameraOverview({
      node: node(1), cameraRows: [], now: NOW,
      rules: [{ zone_id: 'ombor', rule_type: 'restricted', severity: 'critical' }],
    });
    const ombor = o.zones.find((z) => z.zone_id === 'ombor');
    expect(ombor).toBeDefined();
    expect(ombor.events).toBe(0);
    expect(ombor.cameras).toBe(0);
    expect(ombor.rules[0]).toMatchObject({ rule_type: 'restricted', severity: 'critical' });
  });

  it('zona o\'chirilgan kameralarni alohida sanaydi', () => {
    const o = buildCameraOverview({ node: node(1), now: NOW });
    const palata = o.zones.find((z) => z.zone_id === 'palata');
    expect(palata.cameras).toBe(1);
    expect(palata.cameras_enabled).toBe(0);
  });
});

describe('buildCameraOverview — signallar', () => {
  it('summary.alerts alerts massiv uzunligiga teng', () => {
    const alerts = [{ zone_id: 'ombor' }, { zone_id: 'ombor' }];
    const o = buildCameraOverview({ node: node(1), alerts, now: NOW });
    expect(o.alerts).toHaveLength(2);
    expect(o.summary.alerts).toBe(2);
  });
});
