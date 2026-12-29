// ============================================================
// FALCON AI OS — Xodimlar davomati
//
// Garoo kamera agenti yuzni LOKAL taniydi va bu yerga faqat hodisa
// yuboradi: {ism, kirdi/chiqdi, vaqt}. Telegram mini-app esa yuz izini
// (128 son, backend/services/face-match.js) telefonda hisoblaydi va server
// uni saqlangan iz bilan solishtiradi — izlar BIOMETRIK ma'lumot, API ularni
// hech qachon qaytarmaydi (staff_members.face_descriptors).
//
// Ikki xil kirish:
//   - Agent  -> qurilma tokeni (X-Kiosk-Token), faqat yozish
//   - Xodim  -> JWT, faqat o'qish (hisobotlar)
// ============================================================
import { Router } from 'express';
import { z } from 'zod';
import { makeDeviceAuth, checkRate } from '../services/device-auth.js';
import { savePhotos, readPhotos, deletePhotos } from '../services/staff-face-photos.js';
import { parseFaceSubject, validateFaceEvent } from '../services/face-validation.js';
import { checkInAppointment } from '../services/appointment-checkin.js';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { JWT_ISSUER, verifyTelegramAuth } from '../shared.js';
import { bindTenantDbContext } from '../request-tenant-context.js';
import { canTransition, isOverdue } from '../services/task-service.js';
import {
  validateEnrollment, verifyFrames, issueChallenge, consumeChallenge,
} from '../services/face-match.js';

// Bir odam kelgach, keyingi "keldi" shu vaqt ichida e'tiborga olinmaydi.
// Agent ham buni tekshiradi, lekin ikki kamera bir odamni ko'rsa yoki
// navbat qayta yuborilsa — server oxirgi to'siq bo'lib qoladi.
const DEDUP_WINDOW_MIN = 3;
const GEOFENCE_RADIUS_METERS = 100;
// 'enforce' (standart): kirish uchun yuz tekshiruvi majburiy. 'off' — faqat GPS
// (favqulodda: kamera/yuz ishlamay qolsa .env da ATTENDANCE_FACE_MODE=off).
const faceModeEnforced = () => String(process.env.ATTENDANCE_FACE_MODE || 'enforce').toLowerCase() !== 'off';

function distanceMeters(lat1, lon1, lat2, lon2) {
  const rad = (v) => (v * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function attendanceRoutes(pool, authMiddleware, checkRole, platformPool) {
  const router = Router();
  const q = async (sql, p = []) => (await pool.query(sql, p)).rows;
  // platformPool — RLS'ni chetlab o'tadi, token-orqali-qidiruv uchun kerak
  // (device-auth.js'dagi izohga qarang: tenant hali noma'lum bo'lgan payt).
  const deviceAuth = makeDeviceAuth(pool, ['attendance'], platformPool || pool);

  // Staff Mini App: Telegram imzosi bilan xodimni aniqlaymiz; klient yuborgan
  // tenant yoki staff IDga ishonmaymiz. Joylashuv faqat davomat hodisasida saqlanadi.
  const exchangeTelegramInitData = (req, res, next) => {
    if (!req.headers['x-telegram-init-data']) {
      return res.status(401).json({ success: false, error: 'Telegram Mini App orqali kiring' });
    }
    return verifyTelegramAuth(req, res, () => {
      try {
        const token = jwt.sign({
          jti: randomUUID(), id: req.user.id, username: req.user.username,
          name: req.user.name, role: req.user.role, tenant_id: req.user.tenant_id,
          staff_id: req.user.staff_id,
        }, process.env.JWT_SECRET, {
          algorithm: 'HS256', issuer: JWT_ISSUER, audience: 'falcon-attendance-mini-app', expiresIn: '12h',
        });
        res.json({ success: true, token, expires_in_seconds: 43200 });
      } catch (e) {
        console.error('[ATTENDANCE mini session]', e);
        res.status(500).json({ success: false, error: 'Mini App sessiyasini yaratib bo\'lmadi' });
      }
    });
  };

  router.post('/mini-app/session', exchangeTelegramInitData);

  const miniAppStaffJwtAuth = (req, res, next) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return res.status(401).json({ success: false, error: 'Mini App sessiyasi talab qilinadi' });
    let user;
    try {
      user = jwt.verify(header.slice(7), process.env.JWT_SECRET, {
        algorithms: ['HS256'], issuer: JWT_ISSUER, audience: 'falcon-attendance-mini-app',
      });
    } catch {
      return res.status(401).json({ success: false, error: 'Mini App sessiyasi tugagan. Ilovani qayta oching.' });
    }
    if (!user.jti || !user.staff_id || !user.tenant_id || !user.id) {
      return res.status(403).json({ success: false, error: 'Mini App sessiyasi noto‘g‘ri' });
    }
    req.user = user;
    req.tenant_id = user.tenant_id;
    return bindTenantDbContext(user.tenant_id, res, async () => {
      try {
        const staff = (await q(
          `SELECT id FROM staff_members
            WHERE tenant_id = $1 AND id = $2 AND telegram_id = $3 AND is_active = true`,
          [user.tenant_id, user.staff_id, user.id]
        ))[0];
        if (!staff) return res.status(403).json({ success: false, error: 'Xodim hisobi faol emas yoki Telegram aloqasi o‘zgargan' });
        return next();
      } catch (e) {
        console.error('[ATTENDANCE mini staff auth]', e);
        return res.status(500).json({ success: false, error: 'Xodim hisobini tekshirib bo‘lmadi' });
      }
    });
  };

  router.get('/geofence', authMiddleware, checkRole('ceo', 'admin', 'superadmin'), async (req, res) => {
    try {
      const tenantId = req.user?.tenant_id || req.tenant_id;
      const rows = await q(
        'SELECT attendance_latitude AS latitude, attendance_longitude AS longitude FROM tenants WHERE id = $1',
        [tenantId]
      );
      res.json({ success: true, radius_meters: GEOFENCE_RADIUS_METERS, center: rows[0]?.latitude != null && rows[0]?.longitude != null ? rows[0] : null });
    } catch (e) {
      console.error('[ATTENDANCE geofence get]', e);
      res.status(500).json({ success: false, error: 'Klinika geozonasini olib bo\'lmadi' });
    }
  });

  router.put('/geofence', authMiddleware, checkRole('ceo', 'admin', 'superadmin'), async (req, res) => {
    const parsed = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ success: false, error: 'Klinika koordinatalari noto\'g\'ri' });
    try {
      const tenantId = req.user?.tenant_id || req.tenant_id;
      const { latitude, longitude } = parsed.data;
      const rows = await q(
        `UPDATE tenants SET attendance_latitude = $2, attendance_longitude = $3
          WHERE id = $1 RETURNING attendance_latitude AS latitude, attendance_longitude AS longitude`,
        [tenantId, latitude, longitude]
      );
      if (!rows[0]) return res.status(404).json({ success: false, error: 'Klinika topilmadi' });
      res.json({ success: true, radius_meters: GEOFENCE_RADIUS_METERS, center: rows[0] });
    } catch (e) {
      console.error('[ATTENDANCE geofence save]', e);
      res.status(500).json({ success: false, error: 'Klinika geozonasini saqlab bo\'lmadi' });
    }
  });

  router.get('/mini-app/status', miniAppStaffJwtAuth, async (req, res) => {
    try {
      const tenantId = req.user?.tenant_id;
      const staffId = req.user?.staff_id;
      if (!tenantId || !staffId) return res.status(403).json({ success: false, error: 'Xodim hisobi topilmadi' });
      const [staffInfo, events, centers] = await Promise.all([
        q(
          `SELECT sm.full_name, sm.role, sm.position, sm.phone, sm.photo_url, (sm.face_descriptors IS NOT NULL) AS face_enrolled, sm.current_shift, t.name AS tenant_name
             FROM staff_members sm
             JOIN tenants t ON t.id = sm.tenant_id
            WHERE sm.tenant_id = $1 AND sm.id = $2 LIMIT 1`,
          [tenantId, staffId]
        ),
        q(
          `SELECT id, direction, occurred_at, latitude, longitude, location_accuracy_m
             FROM attendance_events
            WHERE tenant_id = $1 AND staff_member_id = $2
              AND subject_type = 'staff'
              AND occurred_at >= ((now() AT TIME ZONE 'Asia/Tashkent')::date::timestamp - interval '5 hours')
            ORDER BY occurred_at DESC LIMIT 1`,
          [tenantId, staffId]
        ),
        q(
          'SELECT attendance_latitude AS latitude, attendance_longitude AS longitude FROM tenants WHERE id = $1',
          [tenantId]
        )
      ]);
      const s = staffInfo[0];
      const center = centers[0];
      res.json({
        success: true,
        staff: {
          id: staffId,
          name: s?.full_name || req.user.name,
          role: s?.role || req.user.role || 'staff',
          position: s?.position || 'Xodim',
          phone: s?.phone || null,
          photo_url: s?.photo_url || null,
          face_enrolled: Boolean(s?.face_enrolled),
          current_shift: s?.current_shift || 'day',
          tenant_name: s?.tenant_name || 'Klinika',
        },
        geofence: center?.latitude != null && center?.longitude != null ? {
          latitude: Number(center.latitude),
          longitude: Number(center.longitude),
          radius_meters: GEOFENCE_RADIUS_METERS,
        } : null,
        last_event: events[0] || null,
      });
    } catch (e) {
      console.error('[ATTENDANCE mini status]', e);
      res.status(500).json({ success: false, error: 'Davomat holatini olib bo\'lmadi' });
    }
  });

  // Xodimning yuzini birinchi marta Telegram Mini App orqali ro'yxatdan o'tkazish
  router.post('/mini-app/enroll-face', miniAppStaffJwtAuth, async (req, res) => {
    try {
      const tenantId = req.user?.tenant_id;
      const staffId = req.user?.staff_id;
      if (!tenantId || !staffId) return res.status(403).json({ success: false, error: 'Xodim hisobi topilmadi' });

      // Yuz izini (descriptor) server saqlaydi; surat esa ixtiyoriy (Garoo kamera agenti uchun).
      const { face_image, face_images, descriptors, consent } = req.body || {};
      if (consent !== true) {
        return res.status(422).json({ success: false, code: 'CONSENT_REQUIRED', error: 'Yuzni kiritish uchun roziligingiz kerak. Ilovani yopib, qayta oching.' });
      }
      const check = validateEnrollment(descriptors);
      if (!check.ok) return res.status(422).json({ success: false, code: 'ENROLL_REJECTED', error: check.error });

      const existing = (await q(
        'SELECT face_descriptors IS NOT NULL AS enrolled FROM staff_members WHERE tenant_id = $1 AND id = $2',
        [tenantId, staffId]
      ))[0];
      if (existing?.enrolled) {
        return res.status(409).json({ success: false, code: 'ALREADY_ENROLLED', error: 'Yuz allaqachon ro\'yxatdan o\'tgan. O\'zgartirish uchun administratorga murojaat qiling.' });
      }

      const images = Array.isArray(face_images) ? face_images : [face_image];
      const photoUrl = savePhotos(tenantId, staffId, images);

      await q(
        `UPDATE staff_members
            SET face_descriptors = $1::jsonb, face_enrolled = true, face_enrolled_at = NOW(),
                face_consent_at = NOW(),
                photo_url = COALESCE($2, photo_url), updated_at = NOW()
          WHERE tenant_id = $3 AND id = $4`,
        [JSON.stringify(descriptors), photoUrl, tenantId, staffId]
      );

      res.json({ success: true, message: 'Yuz muvaffaqiyatli ro‘yxatdan o‘tkazildi', photo_url: photoUrl });
    } catch (e) {
      console.error('[ATTENDANCE enroll face]', e);
      res.status(500).json({ success: false, error: 'Yuzni ro‘yxatdan o‘tkazib bo‘lmadi' });
    }
  });

  // Check-in oldidan bir martalik topshiriq: oldindan yozib olingan kadrlarni qayta yuborishdan himoya.
  router.post('/mini-app/face-challenge', miniAppStaffJwtAuth, (req, res) => {
    const staffId = req.user?.staff_id;
    if (!checkRate(`attendance-face-challenge:${staffId}`, 20, 60_000)) {
      return res.status(429).json({ success: false, error: 'Juda ko‘p urinish. Birozdan keyin qayta urinib ko‘ring.' });
    }
    res.json({ success: true, ...issueChallenge(staffId), face_required: faceModeEnforced() });
  });

  // Administrator xodimning yuzini qayta ro'yxatdan o'tkazish uchun tozalaydi
  // (yangi telefon, yomon enrollment, xodim almashishi).
  router.delete('/staff/:id/face', authMiddleware, checkRole('ceo', 'admin', 'superadmin'), async (req, res) => {
    try {
      const tenantId = req.user?.tenant_id || req.tenant_id;
      const rows = await q(
        `UPDATE staff_members
            SET face_descriptors = NULL, face_enrolled = false, face_enrolled_at = NULL,
                face_consent_at = NULL, photo_url = NULL, updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2 RETURNING id`,
        [tenantId, req.params.id]
      );
      if (!rows[0]) return res.status(404).json({ success: false, error: 'Xodim topilmadi' });
      deletePhotos(tenantId, rows[0].id);
      res.json({ success: true });
    } catch (e) {
      console.error('[ATTENDANCE face reset]', e);
      res.status(500).json({ success: false, error: 'Yuzni tozalab bo\'lmadi' });
    }
  });

  // Klinika Garoo kamerasi agenti uchun xodimlarning yuz fotosuratlari ro'yxati
  router.get('/staff-faces', deviceAuth, async (req, res) => {
    try {
      const tenantId = req.deviceTenantId;
      const rows = await q(
        `SELECT id, full_name, role, position, face_enrolled_at,
                (face_enrolled = true AND photo_url IS NOT NULL) AS face_enrolled
           FROM staff_members
          WHERE tenant_id = $1 AND is_active = true
          ORDER BY id ASC`,
        [tenantId]
      );
      res.json({ success: true, count: rows.length, staff: rows });
    } catch (e) {
      console.error('[ATTENDANCE staff faces]', e);
      res.status(500).json({ success: false, error: 'Xodimlar ro‘yxatini olib bo‘lmadi' });
    }
  });

  // Kamera agenti bitta xodimning rasmlarini oladi va o'z bazasiga qo'shadi.
  router.get('/staff-faces/:id/photos', deviceAuth, async (req, res) => {
    try {
      const tenantId = req.deviceTenantId;
      if (!/^\d{1,18}$/.test(req.params.id)) return res.status(400).json({ success: false, error: 'Xodim raqami noto‘g‘ri' });
      const staff = (await q(
        `SELECT id, photo_url FROM staff_members
          WHERE tenant_id = $1 AND id = $2 AND is_active = true AND face_enrolled = true`,
        [tenantId, req.params.id]
      ))[0];
      if (!staff) return res.status(404).json({ success: false, error: 'Yuzi kiritilgan xodim topilmadi' });
      const photos = readPhotos(tenantId, staff.id, staff.photo_url).map((b) => b.toString('base64'));
      res.set('Cache-Control', 'no-store').json({ success: true, photos });
    } catch (e) {
      console.error('[ATTENDANCE staff photos]', e);
      res.status(500).json({ success: false, error: 'Xodim rasmini olib bo‘lmadi' });
    }
  });

  const miniEventSchema = z.object({
    direction: z.enum(['in', 'out']),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(10000),
    // Yuz: kirish ('in') uchun majburiy (ATTENDANCE_FACE_MODE=off bo'lmasa).
    challenge_id: z.string().max(64).optional(),
    frames: z.array(z.object({
      descriptor: z.array(z.number()).length(128),
      yaw: z.number(),
    })).max(12).optional(),
  });

  router.post('/mini-app/events', miniAppStaffJwtAuth, async (req, res) => {
    const parsed = miniEventSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ success: false, error: 'Joylashuv yoki amal ma\'lumoti noto\'g\'ri' });
    const tenantId = req.user?.tenant_id;
    const staffId = req.user?.staff_id;
    if (!tenantId || !staffId) return res.status(403).json({ success: false, error: 'Xodim hisobi topilmadi' });
    if (!checkRate(`attendance-mini-event:${staffId}`, 10, 60_000)) {
      return res.status(429).json({ success: false, error: 'Juda ko‘p urinish. Birozdan keyin qayta urinib ko‘ring.' });
    }
    const { direction, latitude, longitude, accuracy } = parsed.data;
      let center;
      try {
        const centers = await q(
          'SELECT attendance_latitude AS latitude, attendance_longitude AS longitude FROM tenants WHERE id = $1',
          [tenantId]
        );
        center = centers[0];
      } catch (e) {
        console.error('[ATTENDANCE mini event geofence]', e);
        return res.status(500).json({ success: false, error: 'Geozonani o\'qib bo\'lmadi' });
      }
      if (center?.latitude == null || center?.longitude == null) {
        return res.status(409).json({ success: false, error: 'Klinika geozonasi sozlanmagan. Administrator bilan bog\'laning.' });
      }
      if (accuracy > GEOFENCE_RADIUS_METERS) {
        return res.status(422).json({ success: false, error: 'Joylashuv aniqligi yetarli emas. GPS aniqligini yoqib, qayta urinib ko\'ring.' });
      }
      const distance = distanceMeters(Number(center.latitude), Number(center.longitude), latitude, longitude);
      if (distance + accuracy > GEOFENCE_RADIUS_METERS && direction === 'in') {
        return res.status(403).json({
          success: false,
          error: `Siz klinika markazidan taxminan ${Math.round(distance)} m uzoqdasiz (GPS aniqligi ±${Math.round(accuracy)} m). Davomatni qayd etish uchun 100 m radius ichida, aniqroq GPS bilan urinib ko‘ring.`,
          inside_geofence: false,
          distance_meters: Math.round(distance),
          radius_meters: GEOFENCE_RADIUS_METERS,
        });
      }
    let faceResult = null;
    if (direction === 'in' && faceModeEnforced()) {
      try {
        const row = (await q(
          'SELECT face_descriptors FROM staff_members WHERE tenant_id = $1 AND id = $2 AND is_active = true',
          [tenantId, staffId]
        ))[0];
        if (!row?.face_descriptors) {
          return res.status(409).json({ success: false, code: 'FACE_NOT_ENROLLED', error: 'Avval yuzingizni ro\'yxatdan o\'tkazing ("Yuzni kiritish" tugmasi).' });
        }
        const { challenge_id, frames } = parsed.data;
        if (!challenge_id || !consumeChallenge(challenge_id, staffId)) {
          return res.status(403).json({ success: false, code: 'CHALLENGE_INVALID', error: 'Tekshiruv muddati tugagan. Qaytadan urinib ko\'ring.' });
        }
        faceResult = verifyFrames(row.face_descriptors, frames);
        if (!faceResult.ok) {
          console.warn(`[ATTENDANCE face rejected] staff=${staffId} code=${faceResult.code}`);
          return res.status(403).json({ success: false, code: faceResult.code, error: faceResult.error });
        }
      } catch (e) {
        console.error('[ATTENDANCE mini event face]', e);
        return res.status(500).json({ success: false, error: 'Yuzni tekshirib bo\'lmadi' });
      }
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const staffLock = await client.query(
        `SELECT id FROM staff_members
          WHERE tenant_id = $1 AND id = $2 AND is_active = true
          FOR UPDATE`,
        [tenantId, staffId]
      );
      if (!staffLock.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, error: 'Xodim hisobi faol emas' });
      }
      const last = await client.query(
        `SELECT direction FROM attendance_events
          WHERE tenant_id = $1 AND staff_member_id = $2 AND subject_type = 'staff'
            AND occurred_at >= ((now() AT TIME ZONE 'Asia/Tashkent')::date::timestamp - interval '5 hours')
          ORDER BY occurred_at DESC LIMIT 1 FOR UPDATE`,
        [tenantId, staffId]
      );
      if (last.rows[0]?.direction === direction) {
        await client.query('ROLLBACK');
        return res.status(409).json({ success: false, error: direction === 'in' ? 'Bugun ishga kelganingiz qayd qilingan' : 'Bugun ishdan ketganingiz qayd qilingan' });
      }
      // Faqat server tekshirgan natija yoziladi (mijoz da'vosi emas). Yuz
      // tekshirilmagan bo'lsa (chiqish yoki rejim 'off') — liveness_ok=false.
      const livenessScore = faceResult ? Number(faceResult.yawRange.toFixed(3)) : null;
      const frameCount = faceResult ? faceResult.frameCount : null;
      const livenessOk = Boolean(faceResult);
      const confidence = faceResult ? Number(faceResult.confidence.toFixed(3)) : null;

      const inserted = await client.query(
        `INSERT INTO attendance_events
           (tenant_id, person_name, staff_member_id, direction, occurred_at, source,
            subject_type, latitude, longitude, location_accuracy_m, liveness_score, frame_count, liveness_ok, confidence)
         SELECT $1, s.full_name, s.id, $3, now(), 'telegram', 'staff', $4, $5, $6, $7, $8, $9, $10
           FROM staff_members s
          WHERE s.tenant_id = $1 AND s.id = $2 AND s.is_active = true
         RETURNING id, direction, occurred_at, latitude, longitude, location_accuracy_m, liveness_ok`,
        [tenantId, staffId, direction, latitude, longitude, accuracy, livenessScore, frameCount, livenessOk, confidence]
      );
      if (!inserted.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, error: 'Xodim hisobi faol emas' });
      }
      await client.query('COMMIT');
      res.status(201).json({ success: true, event: inserted.rows[0] });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[ATTENDANCE mini event]', e);
      res.status(500).json({ success: false, error: 'Davomatni saqlashda xatolik' });
    } finally {
      client.release();
    }
  });

  // Mini App ochiq turgan vaqtda geozonadan chiqishni kuzatamiz. Telegram
  // WebView fon rejimida joylashuvni kafolatlamaydi; server faqat haqiqiy
  // Telegram initData bilan kelgan kuzatuvlarni qabul qiladi.
  router.post('/mini-app/location', miniAppStaffJwtAuth, async (req, res) => {
    const parsed = z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      accuracy: z.number().min(0).max(10000),
    }).safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ success: false, error: 'Joylashuv ma\'lumoti noto\'g\'ri' });
    const tenantId = req.user?.tenant_id;
    const staffId = req.user?.staff_id;
    if (!tenantId || !staffId) return res.status(403).json({ success: false, error: 'Xodim hisobi topilmadi' });
    if (!checkRate(`attendance-mini-location:${staffId}`, 5, 60_000)) {
      return res.status(429).json({ success: false, error: 'Joylashuv tez-tez yuborildi' });
    }
    const { latitude, longitude, accuracy } = parsed.data;
    if (accuracy > GEOFENCE_RADIUS_METERS) return res.json({ success: true, location_reliable: false });
    try {
      const centers = await q(
        'SELECT attendance_latitude AS latitude, attendance_longitude AS longitude FROM tenants WHERE id = $1',
        [tenantId]
      );
      const center = centers[0];
      if (center?.latitude == null || center?.longitude == null) {
        return res.status(409).json({ success: false, error: 'Klinika geozonasi sozlanmagan' });
      }
      const distance = distanceMeters(Number(center.latitude), Number(center.longitude), latitude, longitude);
      if (distance - accuracy <= GEOFENCE_RADIUS_METERS) {
        return res.json({ success: true, inside_geofence: distance <= GEOFENCE_RADIUS_METERS, boundary_uncertain: distance > GEOFENCE_RADIUS_METERS });
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const staffLock = await client.query(
          `SELECT id FROM staff_members WHERE tenant_id = $1 AND id = $2 AND is_active = true FOR UPDATE`,
          [tenantId, staffId]
        );
        if (!staffLock.rows[0]) {
          await client.query('ROLLBACK');
          return res.status(403).json({ success: false, error: 'Xodim hisobi faol emas' });
        }
        const last = await client.query(
          `SELECT direction FROM attendance_events
            WHERE tenant_id = $1 AND staff_member_id = $2 AND subject_type = 'staff'
              AND occurred_at >= ((now() AT TIME ZONE 'Asia/Tashkent')::date::timestamp - interval '5 hours')
            ORDER BY occurred_at DESC LIMIT 1`,
          [tenantId, staffId]
        );
        if (last.rows[0]?.direction !== 'in') {
          await client.query('COMMIT');
          return res.json({ success: true, inside_geofence: false, already_checked_out: true });
        }
        const inserted = await client.query(
          `INSERT INTO attendance_events
             (tenant_id, person_name, staff_member_id, direction, occurred_at, source,
              subject_type, latitude, longitude, location_accuracy_m, flag)
           SELECT $1, full_name, id, 'out', now(), 'telegram', 'staff', $3, $4, $5, 'outside_geofence'
             FROM staff_members WHERE tenant_id = $1 AND id = $2
           RETURNING id, direction, occurred_at, latitude, longitude, location_accuracy_m`,
          [tenantId, staffId, latitude, longitude, accuracy]
        );
        await client.query('COMMIT');
        res.json({ success: true, inside_geofence: false, checked_out: true, event: inserted.rows[0] });
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    } catch (e) {
      console.error('[ATTENDANCE mini geofence monitor]', e);
      res.status(500).json({ success: false, error: 'Geozona holatini tekshirishda xatolik' });
    }
  });

  router.get('/mini-app/tasks', miniAppStaffJwtAuth, async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const staffId = req.user.staff_id;
      const rows = await q(
        `SELECT id, title, description, due_at, status, done_at, result_note,
                duty_template_id, generated_for_date, created_at, shift_type
           FROM staff_tasks
          WHERE tenant_id = $1 AND staff_member_id = $2
            AND (generated_for_date = (now() AT TIME ZONE 'Asia/Tashkent')::date
              OR (duty_template_id IS NULL AND (created_at AT TIME ZONE 'Asia/Tashkent')::date = (now() AT TIME ZONE 'Asia/Tashkent')::date)
              OR (status <> 'done' AND due_at < now() AND due_at >= now() - interval '3 days'))
          ORDER BY (status = 'done') ASC, due_at ASC NULLS LAST, created_at ASC
          LIMIT 100`,
        [tenantId, staffId]
      );
      const tasks = rows.map((task) => ({ ...task, overdue: isOverdue(task) }));
      res.json({ success: true, date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' }), tasks });
    } catch (e) {
      console.error('[ATTENDANCE mini tasks]', e);
      res.status(500).json({ success: false, error: 'Kunlik vazifalarni olib bo\'lmadi' });
    }
  });

  router.post('/mini-app/shift', miniAppStaffJwtAuth, async (req, res) => {
    try {
      const shift = req.body?.shift === 'night' ? 'night' : 'day';
      await q(
        'UPDATE staff_members SET current_shift = $1 WHERE tenant_id = $2 AND id = $3',
        [shift, req.user.tenant_id, req.user.staff_id]
      );
      res.json({ success: true, current_shift: shift });
    } catch (e) {
      console.error('[ATTENDANCE shift update]', e);
      res.status(500).json({ success: false, error: 'Smenani yangilab bo\'lmadi' });
    }
  });

  router.patch('/mini-app/tasks/:id', miniAppStaffJwtAuth, async (req, res) => {
    const taskId = String(req.params.id || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(taskId)) {
      return res.status(400).json({ success: false, error: 'Vazifa ID noto\'g\'ri' });
    }
    const parsed = z.object({ status: z.enum(['in_progress', 'done']) }).safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ success: false, error: 'Vazifa holati noto\'g\'ri' });
    try {
      const current = await q(
        'SELECT id, status FROM staff_tasks WHERE tenant_id = $1 AND staff_member_id = $2 AND id = $3',
        [req.user.tenant_id, req.user.staff_id, taskId]
      );
      if (!current[0]) return res.status(404).json({ success: false, error: 'Vazifa topilmadi' });
      if (!canTransition(current[0].status, parsed.data.status)) {
        return res.status(409).json({ success: false, error: 'Vazifa holati allaqachon o‘zgargan' });
      }
      const allowedPrevious = parsed.data.status === 'done' ? ['pending', 'in_progress'] : ['pending'];
      const rows = await q(
        `UPDATE staff_tasks
            SET status = $4::varchar,
                done_at = CASE WHEN $4::varchar = 'done' THEN now() ELSE done_at END,
                updated_at = now()
          WHERE tenant_id = $1 AND staff_member_id = $2 AND id = $3 AND status = ANY($5::varchar[])
          RETURNING id, title, status, done_at, shift_type`,
        [req.user.tenant_id, req.user.staff_id, taskId, parsed.data.status, allowedPrevious]
      );
      if (!rows[0]) return res.status(409).json({ success: false, error: 'Vazifa holati allaqachon o‘zgargan' });
      res.json({ success: true, task: rows[0] });
    } catch (e) {
      console.error('[ATTENDANCE mini task update]', e);
      res.status(500).json({ success: false, error: 'Vazifa holatini yangilab bo\'lmadi' });
    }
  });

  // ── AGENT: hodisalarni qabul qilish ───────────────────────

  const eventSchema = z.object({
    person_name: z.string().min(1).max(120),
    direction: z.enum(['in', 'out']),
    // ISO 8601. Agent lokal vaqtini yuboradi (uzilishdan keyin ham
    // haqiqiy vaqt saqlanishi uchun — qabul vaqti emas).
    occurred_at: z.string().min(10).max(40),
    confidence: z.number().min(0).max(1).optional(),
    // Face ID v2 (PR #10) maydonlari — eski agent yubormasligi mumkin.
    subject_type: z.enum(['staff', 'patient']).optional(),
    frame_count: z.number().int().min(1).max(50).optional(),
    liveness_score: z.number().min(0).max(1).optional(),
    liveness_ok: z.boolean().optional(),
  });

  const batchSchema = z.object({
    events: z.array(eventSchema).min(1).max(500),
  });

  router.post('/events', deviceAuth, async (req, res) => {
    // Agent normalda kuniga bir necha yuz hodisa yuboradi. Daqiqada 60 ta
    // so'rov — uzilishdan keyingi katta navbat uchun ham yetarli.
    if (!checkRate(`att:${req.device.id}`, 60, 60_000)) {
      return res.status(429).json({ success: false, error: 'Juda ko\'p so\'rov' });
    }

    const parsed = batchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'Ma\'lumot noto\'g\'ri',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const tenantId = req.deviceTenantId;
    const client = await pool.connect();
    let accepted = 0;
    let duplicates = 0;
    let autoCheckedIn = 0;

    try {
      await client.query('BEGIN');

      for (const ev of parsed.data.events) {
        const when = new Date(ev.occurred_at);
        if (Number.isNaN(when.getTime())) { duplicates += 1; continue; }

        // Kelajakdagi vaqtni qabul qilmaymiz — agentda soat noto'g'ri
        // bo'lsa davomat buziladi. 5 daqiqa zaxira (soat farqi uchun).
        if (when.getTime() > Date.now() + 5 * 60_000) { duplicates += 1; continue; }

        // Kim ekanini aniqlash: agent to'g'ridan-to'g'ri subject_type
        // yuboradi; eski agentda papka prefiksiga qaraymiz.
        const parsedSubject = parseFaceSubject(ev.person_name);
        const subjectType = ev.subject_type || parsedSubject.subjectType;
        const personName = ev.subject_type ? ev.person_name : parsedSubject.personName;

        // Server qayta tekshiruvi: past ishonch (bemorlar), soxta rasm yoki kam kadr
        const check = validateFaceEvent(ev);
        if (!check.ok) {
          // Ishonchsiz yuz aniqlash rad etiladi (bemorlar xodimga o'xshab qolib 'keldi' bo'lmasligi uchun)
          console.warn(`[ATTENDANCE REJECTED] ${personName} (${subjectType}): ${check.flag}, confidence=${ev.confidence}`);
          duplicates += 1;
          continue;
        }

        // Yaqin oynada shu odamning shu yo'nalishdagi hodisasi bormi?
        const { rows } = await client.query(
          `SELECT 1 FROM attendance_events
            WHERE tenant_id = $1 AND person_name = $2 AND direction = $3 AND subject_type = $4
              AND occurred_at BETWEEN $5::timestamptz - INTERVAL '${DEDUP_WINDOW_MIN} minutes'
                                  AND $5::timestamptz + INTERVAL '${DEDUP_WINDOW_MIN} minutes'
            LIMIT 1`,
          [tenantId, personName, ev.direction, subjectType, when.toISOString()]
        );
        if (rows.length) { duplicates += 1; continue; }

        let doctorId = null;
        let patientId = null;
        if (subjectType === 'staff') {
          // Ismni shifokor bilan bog'lashga urinamiz (ixtiyoriy — bog'lanmasa
          // ham davomat ishlayveradi, chunki ism matn sifatida saqlanadi)
          doctorId = (await client.query(
            `SELECT id FROM doctors
              WHERE tenant_id = $1
                AND lower(trim(first_name || ' ' || coalesce(last_name,''))) = lower(trim($2))
              LIMIT 1`,
            [tenantId, personName]
          )).rows[0]?.id || null;
        } else {
          patientId = (await client.query(
            `SELECT id FROM patients
              WHERE tenant_id = $1
                AND lower(trim(first_name || ' ' || coalesce(last_name,''))) = lower(trim($2))
              LIMIT 1`,
            [tenantId, personName]
          )).rows[0]?.id || null;
        }

        // Eski agent (tiriklik/ishonch ma'lumotisiz) xodim hodisasi tasdiqlanmagan: dalil sifatida
        // saqlanadi, lekin 'rejected_*' bayrog'i bilan kunlik hisobotga kirmaydi.
        const storedFlag = check.flag || (check.legacy && subjectType === 'staff' ? 'rejected_legacy' : null);

        await client.query(
          `INSERT INTO attendance_events
             (tenant_id, person_name, doctor_id, patient_id, direction, occurred_at,
              device_id, source, confidence, subject_type, frame_count,
              liveness_score, liveness_ok, flag)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'face',$8,$9,$10,$11,$12,$13)
           ON CONFLICT DO NOTHING`,
          [tenantId, personName, doctorId, patientId, ev.direction,
           when.toISOString(), req.device.id, ev.confidence ?? null,
           subjectType, ev.frame_count ?? null,
           ev.liveness_score ?? null, ev.liveness_ok ?? false, storedFlag]
        );
        accepted += 1;

        // Bemor keldi va liveness o'tdi -> bugungi bronini avtomatik
        // check-in qilamiz (navbatga tushadi). Best-effort: check-in
        // xatosi hodisani bekor qilmaydi.
        if (subjectType === 'patient' && ev.direction === 'in' && check.ok) {
          try {
            const appt = (await client.query(
              `SELECT id FROM appointments
                WHERE tenant_id = $1
                  AND lower(trim(patient_name)) = lower(trim($2))
                  AND scheduled_at::date = CURRENT_DATE
                  AND arrived_at IS NULL
                  AND status IN ('scheduled', 'confirmed')
                ORDER BY scheduled_at LIMIT 1`,
              [tenantId, personName]
            )).rows[0];
            if (appt) {
              await checkInAppointment(pool, {
                tenantId, appointmentId: appt.id, source: 'face', actorUserId: null,
              });
              autoCheckedIn += 1;
            }
          } catch (checkinErr) {
            console.warn('[ATTENDANCE avto check-in]', checkinErr.message);
          }
        }
      }

      await client.query('COMMIT');
      res.json({ success: true, accepted, duplicates, auto_checked_in: autoCheckedIn });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[ATTENDANCE ingest]', e);
      res.status(500).json({ success: false, error: 'Saqlashda xatolik' });
    } finally {
      client.release();
    }
  });

  // ── XODIM: hisobotlar (JWT) ───────────────────────────────

  /**
   * Kunlik jadval: har odam uchun birinchi kirish, oxirgi chiqish,
   * kelishlar soni va hozir ichkarida ekani.
   *
   * "Hozir ichkarida" = oxirgi hodisa 'in' bo'lsa. Agent 'out' ni
   * xodim uzoq ko'rinmaganda yozadi, shuning uchun bu ishonchli.
   */
  async function dailyReport(tenantId, dateStr) {
    return q(
      `WITH ev AS (
         SELECT person_name, direction, occurred_at,
                row_number() OVER (PARTITION BY person_name ORDER BY occurred_at DESC) AS rn_desc
           FROM attendance_events
          WHERE tenant_id = $1 AND date(occurred_at AT TIME ZONE 'Asia/Tashkent') = $2::date
            AND subject_type = 'staff'
            AND (flag IS NULL OR flag NOT LIKE 'rejected%')
       )
       SELECT person_name,
              min(occurred_at) FILTER (WHERE direction = 'in')  AS first_in,
              max(occurred_at) FILTER (WHERE direction = 'out') AS last_out,
              count(*) FILTER (WHERE direction = 'in')::int     AS arrivals,
              bool_or(direction = 'in' AND rn_desc = 1)         AS present
         FROM ev
        GROUP BY person_name
        ORDER BY min(occurred_at) FILTER (WHERE direction = 'in') NULLS LAST`,
      [tenantId, dateStr]
    );
  }

  // GET /api/attendance/today
  // Rol cheklovi: davomat — XODIMLAR ustidan kuzatuv ma'lumoti (kim
  // qachon keldi/ketdi). Ilgari faqat `authMiddleware` turardi, ya'ni
  // istalgan shifokor yoki registrator butun jamoaning davomatini
  // ko'ra olardi. Interfeys menyusi allaqachon ceo/admin bilan
  // cheklangan edi — backend esa emas.
  router.get('/today', authMiddleware, checkRole('ceo', 'admin', 'superadmin'), async (req, res) => {
    try {
      const tenantId = req.user?.tenant_id || req.tenant_id;
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
      const rows = await dailyReport(tenantId, today);

      // Bugun Face ID orqali kelgan bemorlar (registratura uchun tez ko'rinish)
      const patientRows = await q(
        `SELECT person_name, min(occurred_at) AS first_in,
                bool_or(liveness_ok) AS liveness_ok
           FROM attendance_events
          WHERE tenant_id = $1 AND subject_type = 'patient' AND direction = 'in'
            AND date(occurred_at AT TIME ZONE 'Asia/Tashkent') = $2::date
          GROUP BY person_name
          ORDER BY min(occurred_at)`,
        [tenantId, today]
      );

      // Agent tirikmi — davomat qurilmasining oxirgi aloqasi
      const dev = (await q(
        `SELECT name, last_seen_at FROM kiosk_devices
          WHERE tenant_id = $1 AND kind = 'attendance' AND is_active = true
          ORDER BY last_seen_at DESC NULLS LAST LIMIT 1`,
        [tenantId]
      ))[0];
      const online = dev?.last_seen_at
        ? (Date.now() - new Date(dev.last_seen_at).getTime()) < 5 * 60_000
        : false;

      res.json({
        success: true,
        date: today,
        agent: { name: dev?.name || null, last_seen_at: dev?.last_seen_at || null, online },
        present_count: rows.filter((r) => r.present).length,
        arrived_count: rows.length,
        people: rows,
        patient_arrivals: patientRows,
      });
    } catch (e) {
      console.error('[ATTENDANCE today]', e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // GET /api/attendance/report?date=YYYY-MM-DD
  router.get('/report', authMiddleware, checkRole('ceo', 'admin', 'superadmin'), async (req, res) => {
    try {
      const tenantId = req.user?.tenant_id || req.tenant_id;
      const d = String(req.query.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        return res.status(400).json({ success: false, error: 'date=YYYY-MM-DD kerak' });
      }
      const rows = await dailyReport(tenantId, d);
      res.json({ success: true, date: d, people: rows });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // GET /api/attendance/events?date=&type=staff|patient|all — xom hodisalar
  router.get('/events', authMiddleware, checkRole('ceo', 'admin', 'superadmin'), async (req, res) => {
    try {
      const tenantId = req.user?.tenant_id || req.tenant_id;
      const d = String(req.query.date || '').slice(0, 10) ||
        new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
      const type = String(req.query.type || 'all');
      if (!['staff', 'patient', 'all'].includes(type)) {
        return res.status(400).json({ success: false, error: 'type=staff|patient|all' });
      }
      const where = type === 'all' ? '' : ' AND subject_type = $3';
      const params = type === 'all' ? [tenantId, d] : [tenantId, d, type];
      const rows = await q(
        `SELECT person_name, direction, occurred_at, confidence, source,
                latitude, longitude, location_accuracy_m,
                subject_type, frame_count, liveness_score, liveness_ok, flag
           FROM attendance_events
          WHERE tenant_id = $1 AND date(occurred_at AT TIME ZONE 'Asia/Tashkent') = $2::date${where}
          ORDER BY occurred_at DESC
          LIMIT 500`,
        params
      );
      res.json({ success: true, date: d, events: rows });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  return router;
}
