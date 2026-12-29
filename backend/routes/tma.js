import { midwifeAgent, calculateGestationalAge, PREGNANCY_WEEKS_DATA, statedOwnWeek } from '../../ai/agents/midwife-agent.js';
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { safeError } from '../services/safe-error.js';
import { verifyTelegramInitData } from '../shared.js';
import { checkInAppointment } from '../services/appointment-checkin.js';
import { generateMrn } from '../services/patient-store.js';
import { listConsultations } from '../services/consultation-catalog.js';
import { recognizeBooking, decodeAudio, MAX_AUDIO_BYTES, todayInTashkent } from '../services/voice-booking.js';
import { findClip, readClip } from '../services/aziza-voice.js';
import { saveUnanswered } from '../services/aziza-questions.js';
import { gestationDays } from '../cron/pregnancy-reminders.js';
import { bindTenantDbContext } from '../request-tenant-context.js';
import { isTtsEnabled, synthesize } from '../services/tts-client.js';

// Klinika vaqti. toISOString() UTC beradi — bemorga 5 soat oldingi vaqt ko'rinardi.
const clinicTimeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' });
const clinicTime = (date) => clinicTimeFormat.format(new Date(date));
const isUuid = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(v || ''));

// bookingCore - booking.js bilan BIR XIL bron yozish/vaqt hisoblash mantig'i
// (backend/routes/booking.js: createBookingCore). Shu tufayli Telegram orqali
// yozilgan bemor registratura va kiosk bilan bir xil `appointments`
// jadvalida, bir xil navbatda ko'rinadi. Tenant esa har bir so'rovda
// clinic code (start_param / x-clinic-code) orqali aniqlanadi -
// quyidagi middleware qarang.
export default function tmaRoutes(pool, bookingCore, platformPool = pool) {
  const router = Router();
  const DAY_NAMES = { 1:'Dushanba', 2:'Seshanba', 3:'Chorshanba', 4:'Payshanba', 5:'Juma', 6:'Shanba', 7:'Yakshanba' };

  // Barcha TMA endpointlari uchun Telegram autentifikatsiyasi tekshiriladi.
  // Bemor shaxsiy ma'lumotlari (profil, navbat, qabullar, tahlillar) qat'iy tekshiriladi.
  // Umumiy klinik ma'lumotlar (xizmatlar katalogi, narxlar, shifokorlar ro'yxati)
  // initData bo'lmaganda ham ko'rishga ruxsat beriladi (masalan: veb orqali narxlar bilan tanishish).
  router.use((req, res, next) => {
    const isPublic = ['/services', '/service-categories', '/doctors', '/slots', '/aziza'].some(p => req.path === p || req.path.startsWith(p + '/'));
    if (isPublic && !req.headers['x-telegram-init-data']) {
      // Imzosiz so'rovda ID ga ishonilmaydi: aks holda begona odam sarlavhaga
      // birovning ID sini yozib, uning kartasini o'zgartira olardi.
      req.telegramUser = { id: 'guest' };
      return next();
    }
    return verifyTelegramInitData(req, res, next);
  });

  // Klinikani Telegram deep-link start_param yoki oshkora clinic code orqali
  // tanlaymiz. Bu qiymat vakolat bermaydi: keyingi har bir query bir vaqtning
  // o'zida tenant_id va tasdiqlangan Telegram ID bilan cheklanadi.
  router.use(async (req, res, next) => {
    try {
      const startParam = String(req.telegramStartParam || '').replace(/^clinic[_:-]/i, '');
      const clinicRef = startParam || req.headers['x-clinic-code'];
      const fallback = process.env.TMA_TENANT_ID || 'default';
      const reference = clinicRef || fallback;
      if (!reference) {
        return res.status(400).json({ success: false, error: 'Klinika kodi talab qilinadi' });
      }

      const result = await platformPool.query(
        `SELECT id, code FROM tenants
         WHERE status = 'active' AND (LOWER(code) = LOWER($1) OR id = $1)
         LIMIT 1`,
        [String(reference)]
      );
      const tenant = result.rows[0];
      if (!tenant) return res.status(404).json({ success: false, error: 'Klinika topilmadi' });

      req.tenant_id = tenant.id;
      req.clinic_code = tenant.code || tenant.id;
      res.setHeader('x-tenant-id', tenant.id);
      return bindTenantDbContext(tenant.id, res, next);
    } catch (e) { safeError(res, e); }
  });

  async function q(sql, params = []) {
    const r = await pool.query(sql, params);
    return /^SELECT/i.test(sql.trim()) ? r.rows : r;
  }
  async function qGet(sql, params = []) {
    const r = await pool.query(sql, params);
    return r.rows[0] || null;
  }

  // Bemor identifikatori faqat tekshirilgan Telegram initData'dan (soxtalashtirib bo'lmaydi)
  function getTelegramId(req) {
    return req.telegramUser?.id?.toString() || '';
  }

  function getTenantId(req) {
    return req.tenant_id;
  }

  // Bemor kartasini telegram_id orqali topadi - check-in, navbat va homiladorlik nazorati uchun kerak.
  async function getPatientByTelegram(telegramId) {
    return qGet('SELECT id, tenant_id, first_name, last_name, phone, lmp_date::text AS lmp_date FROM patients WHERE telegram_id = $1', [telegramId]);
  }

  // Homiladorlik muddati oxirgi hayz sanasi (lmp_date) ko'rinishida saqlanadi:
  // hafta raqami eskiradi, sana esa yo'q.
  async function savePregnancy(telegramId, tenantId, lmpDate) {
    if (!telegramId || telegramId === 'guest') return false;
    const days = gestationDays(lmpDate, todayInTashkent());
    if (days == null) return false;
    const params = [Math.floor(days / 7), lmpDate, telegramId, tenantId];
    for (const table of ['patients', 'telegram_users']) {
      await q(
        `UPDATE ${table}
            SET pregnancy_weeks = $1, lmp_date = $2::date, edd_date = $2::date + 280, pregnancy_updated_at = NOW()
          WHERE telegram_id = $3 AND tenant_id = $4`,
        params
      );
    }
    return true;
  }

  const lmpFromWeeks = (weeks) => new Date(Date.parse(`${todayInTashkent()}T00:00:00Z`) - weeks * 7 * 86400000).toISOString().slice(0, 10);

  async function getAzizaProfile(telegramId, tenantId) {
    if (!telegramId || telegramId === 'guest') return null;
    const row = await qGet(
      'SELECT lmp_date::text AS lmp_date, aziza_reminders FROM telegram_users WHERE telegram_id = $1 AND tenant_id = $2',
      [telegramId, tenantId]
    );
    const days = row?.lmp_date ? gestationDays(row.lmp_date, todayInTashkent()) : null;
    return { lmp_date: days == null ? null : row.lmp_date, week: days == null ? null : Math.floor(days / 7), reminders: Boolean(row?.aziza_reminders) };
  }

  /**
   * Bemor kartasini topadi, bo'lmasa Telegram profili asosida ochadi.
   *
   * NEGA KERAK: ilgari karta FAQAT /register-patient orqali ochilardi, lekin
   * tma.html uni hech qachon chaqirmasdi. Natijada patients.telegram_id hech
   * qachon to'lmasdi va butun ilova bo'sh ko'rinardi: /my-queue, /my-appointments
   * bo'sh, "Men keldim" 404, bron esa patient_id=NULL bilan yozilib, bemorning
   * o'z ro'yxatida umuman ko'rinmasdi.
   */
  async function ensurePatient(telegramId, tgUser, tenantId) {
    const found = await getPatientByTelegram(telegramId);
    if (found) return found;

    const firstName = String(tgUser?.first_name || '').trim() || 'Bemor';
    const lastName = String(tgUser?.last_name || '').trim();
    const id = uuidv4();

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const mrn = await generateMrn(pool, tenantId);
        await q(
          `INSERT INTO patients (id, tenant_id, first_name, last_name, telegram_id, medical_record_number)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [id, tenantId, firstName, lastName, telegramId, mrn]
        );
        return { id, tenant_id: tenantId, first_name: firstName, last_name: lastName, phone: null };
      } catch (e) {
        // Parallel so'rov shu telegram_id bilan kartani yaratib ulgurgan bo'lsa
        const dup = await getPatientByTelegram(telegramId);
        if (dup) return dup;
        // MRN to'qnashuvi - qayta urinamiz
        if (e.code === '23505' && attempt < 2) continue;
        throw e;
      }
    }
    return null;
  }

  // ===== Sync/Link Telegram user =====
  router.post('/user/sync', async (req, res) => {
    try {
      const { first_name, username, patient_name } = req.body;
      const telegram_id = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegram_id) return res.status(400).json({ success: false, error: 'Telegram ID topilmadi' });

      const existing = await qGet(
        "SELECT id, tenant_id FROM telegram_users WHERE tenant_id = $1 AND telegram_id = $2",
        [tenantId, telegram_id]
      );
      if (existing) {
        await q("UPDATE telegram_users SET first_name = $1, username = $2 WHERE tenant_id = $3 AND telegram_id = $4",
          [first_name || '', username || '', tenantId, telegram_id]);
        return res.json({ success: true, synced: true });
      }

      await q(
        `INSERT INTO telegram_users (tenant_id, telegram_id, first_name, username, chat_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (tenant_id, telegram_id) DO UPDATE
         SET first_name = EXCLUDED.first_name, username = EXCLUDED.username`,
        [tenantId, telegram_id, first_name || '', username || '', telegram_id]
      );
      res.json({ success: true, synced: true });
    } catch (e) { safeError(res, e); }
  });

  // ===== Get patient data by telegram_id =====
  router.get('/my-data', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegramId) return res.status(400).json({ success: false, error: 'Telegram ID topilmadi' });

      const patient = await qGet(
        "SELECT id, tenant_id, first_name, last_name, phone, birth_date, telegram_id, pregnancy_weeks, lmp_date::text AS lmp_date, edd_date::text AS edd_date, pregnancy_updated_at, created_at FROM patients WHERE tenant_id = $1 AND telegram_id = $2",
        [tenantId, telegramId]
      );
      if (!patient) return res.json({ success: true, registered: false, patient: null });

      res.json({ success: true, registered: true, patient });
    } catch (e) { safeError(res, e); }
  });

  // ===== Register patient with telegram_id =====
  router.post('/register-patient', async (req, res) => {
    try {
      const { first_name, last_name, phone, birth_date } = req.body;
      const telegram_id = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegram_id || !first_name) {
        return res.status(400).json({ success: false, error: 'Telegram ID va ism talab qilinadi' });
      }

      // Find existing patient by telegram_id or phone
      let patient = await qGet(
        "SELECT id, tenant_id FROM patients WHERE tenant_id = $1 AND telegram_id = $2",
        [tenantId, telegram_id]
      );
      if (patient) {
        return res.json({ success: true, registered: true, patient });
      }

      // Check if patient already exists by phone and link
      if (phone) {
        patient = await qGet(
          "SELECT id, tenant_id FROM patients WHERE tenant_id = $1 AND phone = $2 LIMIT 1",
          [tenantId, phone]
        );
        if (patient) {
          await q("UPDATE patients SET telegram_id = $1 WHERE tenant_id = $2 AND id = $3", [telegram_id, tenantId, patient.id]);
          return res.json({ success: true, registered: true, patient });
        }
      }

      // Telegram profil shu klinika kontekstida mavjud bo'lishini ta'minlaymiz.
      await q(
        `INSERT INTO telegram_users (tenant_id, telegram_id, first_name, chat_id)
         VALUES ($1, $2, $3, $2)
         ON CONFLICT (tenant_id, telegram_id) DO NOTHING`,
        [tenantId, telegram_id, first_name]
      );

      // Create new patient
      const id = uuidv4();
      await q(
        "INSERT INTO patients (id, tenant_id, first_name, last_name, phone, birth_date, telegram_id) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [id, tenantId, first_name, last_name || '', phone || '', birth_date || null, telegram_id]
      );

      res.json({
        success: true, registered: true,
        patient: { id, tenant_id: tenantId, first_name, last_name, phone, birth_date, telegram_id }
      });
    } catch (e) { safeError(res, e); }
  });

  // ===== Current queue status — bugungi appointments, kiosk/registratura bilan bir xil manba =====
  router.get('/my-queue', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegramId) return res.status(400).json({ success: false, error: 'Telegram ID topilmadi' });

      const patient = await getPatientByTelegram(telegramId);
      if (!patient) return res.json({ success: true, queue: [] });

      const rows = await q(
        `SELECT a.id, a.access_code, a.status, a.scheduled_at, a.arrived_at,
                a.doctor_name, d.specialization AS department, s.name AS service_name
           FROM appointments a
           LEFT JOIN doctors d ON d.id = a.doctor_id AND d.tenant_id = a.tenant_id
           LEFT JOIN services_catalog s ON s.id = a.service_id AND s.tenant_id = a.tenant_id
          WHERE a.tenant_id = $1 AND a.patient_id = $2
            AND a.scheduled_at::date = CURRENT_DATE
            -- Yakunlangani ham navbatda turgandek ko'rinmasin
            AND a.status NOT IN ('cancelled', 'no_show', 'completed', 'pending_admission')
          ORDER BY a.scheduled_at ASC LIMIT 10`,
        [patient.tenant_id, patient.id]
      );

      const queue = rows.map((r) => ({
        id: r.id,
        access_code: r.access_code,
        department: r.department,
        doctor_name: r.doctor_name,
        service_name: r.service_name,
        // Frontend eski nomlarni kutadi — moslikni saqlaymiz
        status: r.status === 'in_progress' ? 'active' : (r.arrived_at ? 'waiting' : 'scheduled'),
        arrived: !!r.arrived_at,
        appointment_time: clinicTime(r.scheduled_at),
        created_at: r.scheduled_at,
      }));

      res.json({ success: true, queue });
    } catch (e) { safeError(res, e); }
  });

  // ===== Consultation history =====
  router.get('/consultations', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegramId) return res.status(400).json({ success: false, error: 'Telegram ID topilmadi' });

      const patient = await getPatientByTelegram(telegramId);
      if (!patient) return res.json({ success: true, consultations: [] });

      // MAXFIYLIK: ilgari bu ism bo'yicha (`patient_name ILIKE '%ism%'`),
      // tenant va patient_id filtri BO'LMASDAN qidirardi — "Ali" ismli bemor
      // butun bazadagi barcha "Alisher"/"Aliya" konsultatsiyalarini, hatto
      // boshqa klinikalarnikini ham ko'rardi. Endi qat'iy patient_id bo'yicha.
      const consultations = await q(
        `SELECT pc.id, pc.patient_name, pc.raw_text, pc.data_json, pc.created_at,
                d.first_name || ' ' || COALESCE(d.last_name, '') AS doctor_name
         FROM patient_consultations pc
         LEFT JOIN doctors d ON d.id = pc.doctor_id AND d.tenant_id = pc.tenant_id
         WHERE pc.tenant_id = $1 AND pc.patient_id = $2
         ORDER BY pc.created_at DESC LIMIT 20`,
        [patient.tenant_id, patient.id]
      );

      res.json({ success: true, consultations });
    } catch (e) { safeError(res, e); }
  });

  // ===== Referrals =====
  router.get('/referrals', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegramId) return res.status(400).json({ success: false, error: 'Telegram ID topilmadi' });

      const patient = await getPatientByTelegram(telegramId);
      if (!patient) return res.json({ success: true, data: [], total: 0 });

      // MAXFIYLIK: `patient_name ILIKE '%ism%' OR patient_id = ...` shakli
      // boshqa bemorlarning (va boshqa klinikalarning) yo'llanmalarini ham
      // qaytarardi — OR sababli patient_id sharti hech narsani cheklamasdi.
      const referrals = await q(
        `SELECT r.*, rc.name AS receiver_name
         FROM referrals r
         LEFT JOIN referral_partners rc ON rc.id::text = r.receiver_clinic_id
         WHERE r.tenant_id = $1 AND r.patient_id = $2
         ORDER BY r.created_at DESC LIMIT 20`,
        [patient.tenant_id, patient.id]
      );

      res.json({ success: true, data: referrals, total: referrals.length });
    } catch (e) { safeError(res, e); }
  });

  // ===== Reminders =====
  router.get('/reminders', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegramId) return res.json({ success: true, data: [], total: 0 });

      const reminders = await q(
        "SELECT * FROM medication_reminders WHERE tenant_id = $1 AND telegram_id = $2 AND status = 'active' ORDER BY reminder_time ASC",
        [tenantId, telegramId]
      );

      res.json({ success: true, data: reminders, total: reminders.length });
    } catch (e) { safeError(res, e); }
  });

  router.post('/reminders', async (req, res) => {
    try {
      const { medicine_name, dosage, reminder_time, notes } = req.body;
      const telegram_id = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegram_id || !medicine_name || !reminder_time) {
        return res.status(400).json({ success: false, error: 'Telegram ID, dori nomi va vaqt talab qilinadi' });
      }

      const result = await q(
        "INSERT INTO medication_reminders (tenant_id, telegram_id, medicine_name, dosage, reminder_time) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        [tenantId, telegram_id, medicine_name, dosage || '', reminder_time]
      );

      res.json({ success: true, id: result.rows[0]?.id || result[0]?.id });
    } catch (e) { safeError(res, e); }
  });

  router.delete('/reminders/:id', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegramId) return res.status(400).json({ success: false, error: 'Telegram ID topilmadi' });
      // Faqat o'z eslatmasini o'chira oladi
      await q(
        "UPDATE medication_reminders SET status = 'deleted' WHERE id = $1 AND tenant_id = $2 AND telegram_id = $3",
        [req.params.id, tenantId, telegramId]
      );
      res.json({ success: true });
    } catch (e) { safeError(res, e); }
  });

  // ===== Doctors cache & query for TMA & Aziza AI =====
  const doctorsCache = new Map();
  const DOCTORS_CACHE_TTL = 8 * 60 * 1000; // 8 daqiqalik in-memory cache

  function formatDoctorSpecialty(raw) {
    if (!raw) return '';
    const s = raw.toLowerCase().trim();
    if (s.includes('uzi')) return 'UZI mutaxassisi';
    if (s.includes('ginekolog')) return 'Akusher-ginekolog';
    if (s.includes('reproduktolog')) return 'Reproduktolog-ginekolog';
    if (s.includes('urolog')) return 'Urolog-androlog';
    if (s.includes('xirurg')) return 'Jarroh (Xirurg)';
    if (s.includes('pediatr')) return 'Pediatr';
    if (s.includes('terapevt')) return 'Terapevt';
    if (s.includes('kardiolog')) return 'Kardiolog';
    if (s.includes('laborant')) return 'Laborant';
    if (s.includes('rentgen')) return 'Rentgenolog';
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  async function getActiveClinicDoctors(tenantId) {
    const cached = doctorsCache.get(tenantId);
    const now = Date.now();
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    try {
      const rows = await q(
        `SELECT d.id, d.first_name, d.last_name, d.specialty, d.specialization, d.status,
                sm.photo_url, COALESCE(sm.is_active, true) as is_active
         FROM doctors d
         LEFT JOIN staff_members sm ON (sm.doctor_id = d.id)
         WHERE d.tenant_id = $1 AND (d.status IS NULL OR d.status = 'Faol')
         ORDER BY d.first_name, d.last_name`,
        [tenantId]
      );

      const docMap = new Map();

      for (const r of rows) {
        const fullName = [r.first_name, r.last_name].filter(Boolean).join(' ').trim();
        if (!fullName) continue;

        let spec = r.specialization || r.specialty || '';
        if (spec.toLowerCase().includes('musayeva') || spec.toLowerCase().includes('tursunpo') || spec.toLowerCase().includes('mengiqul') || spec.toLowerCase().includes('qurbonov')) {
          spec = r.specialization || '';
        }
        const specLabel = formatDoctorSpecialty(spec);

        let photo = r.photo_url;
        if (!photo) {
          const lower = fullName.toLowerCase();
          if (lower.includes('barno') && lower.includes('musay')) {
            photo = '/uploads/doctors/barno-musayeva.jpg';
          } else if (lower.includes('xoltoji') && lower.includes('qurbon')) {
            photo = '/uploads/doctors/xoltoji-qurbonov.jpg';
          }
        }

        if (!docMap.has(fullName)) {
          docMap.set(fullName, {
            id: r.id,
            first_name: r.first_name,
            last_name: r.last_name,
            full_name: fullName,
            specialties: new Set(specLabel ? [specLabel] : []),
            specialty: specLabel || 'Shifokor',
            specialization: r.specialization || '',
            photo_url: photo || null,
            is_active: r.is_active !== false
          });
        } else {
          const existing = docMap.get(fullName);
          if (specLabel) existing.specialties.add(specLabel);
          if (!existing.photo_url && photo) existing.photo_url = photo;
        }
      }

      const result = Array.from(docMap.values()).map(d => ({
        id: d.id,
        first_name: d.first_name,
        last_name: d.last_name,
        full_name: d.full_name,
        specialty: Array.from(d.specialties).join(', ') || d.specialty,
        specialization: d.specialization,
        photo_url: d.photo_url,
        is_active: d.is_active
      }));

      doctorsCache.set(tenantId, { data: result, expiresAt: now + DOCTORS_CACHE_TTL });
      return result;
    } catch (err) {
      console.error('[TMA] getActiveClinicDoctors error:', err.message);
      return [];
    }
  }

  // ===== Doctors list for TMA =====
  // Tenant bo'yicha filtrlanadi — aks holda boshqa klinikalarning
  // shifokorlari ham aralashib chiqadi (bir bazada bir nechta klinika bor).
  router.get('/doctors', async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const docs = await getActiveClinicDoctors(tenantId);
      res.json({ success: true, doctors: docs });
    } catch (e) { safeError(res, e); }
  });

  // ===== Services list for TMA (bron va xizmatlar katalogi) =====
  router.get('/services', async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { category, search } = req.query;
      let sql = `SELECT id, name, category, specialty, price::float8 AS price, duration_min,
                        lab_norm, COALESCE(is_consultation, false) AS is_consultation
                   FROM services_catalog WHERE tenant_id = $1 AND active = TRUE`;
      const params = [tenantId];
      if (category && category !== 'all') {
        const catLow = category.trim().toLowerCase();
        if (catLow === 'laboratoriya') {
          sql += ` AND (LOWER(category) LIKE 'laboratoriya%' OR LOWER(category) LIKE '%lab%')`;
        } else if (catLow === 'rentgen') {
          sql += ` AND LOWER(category) LIKE 'rentgen%'`;
        } else if (catLow === 'uzi') {
          sql += ` AND (LOWER(category) LIKE 'uzi%' OR (LOWER(category) = 'diagnostika' AND LOWER(name) LIKE '%uzi%'))`;
        } else if (catLow === 'fizioterapiya') {
          sql += ` AND (LOWER(category) LIKE 'fizio%' OR LOWER(name) LIKE '%terapiya%')`;
        } else if (catLow === 'ekg') {
          sql += ` AND (LOWER(category) LIKE '%ekg%' OR LOWER(name) LIKE '%ekg%' OR LOWER(name) LIKE '%elektrokardiogramma%')`;
        } else {
          params.push(category);
          sql += ` AND LOWER(category) = LOWER($${params.length})`;
        }
      }
      if (search && search.trim()) {
        params.push(`%${search.trim()}%`);
        sql += ` AND name ILIKE $${params.length}`;
      }
      sql += ` ORDER BY category NULLS LAST, name ASC`;
      const rows = await q(sql, params);
      res.json({ success: true, services: rows });
    } catch (e) { safeError(res, e); }
  });

  // GET /api/tma/service-categories — Laboratoriya, UZI, Rentgen, Fizioterapiya, EKG bo'limlari
  router.get('/service-categories', async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const rows = await q(
        `SELECT category, COUNT(*)::int AS count
           FROM services_catalog
          WHERE tenant_id = $1 AND active = TRUE
            AND category IS NOT NULL
          GROUP BY category
          ORDER BY count DESC`,
        [tenantId]
      );
      res.json({ success: true, categories: rows });
    } catch (e) { safeError(res, e); }
  });

  // GET /api/tma/consultation-catalog — "Shifokor qabuli" bo'limi.
  // Kiosk va registratura bilan AYNAN bir xil ro'yxat (yagona manba).
  //
  // NOMI NEGA "catalog": bu routerda `/consultations` ALLAQACHON band —
  // u bemorning O'TGAN tibbiy yozuvlarini qaytaradi (220-qator) va
  // tma.html boshqaruv panelida ishlatiladi. Express birinchi mos
  // marshrutni oladi, shuning uchun bir xil nom qo'yilsa bu endpoint
  // umuman ishlamas edi. Nom uchala kanalda bir xil saqlanadi.
  router.get('/consultation-catalog', async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const data = await listConsultations(pool, tenantId);
      res.json({ success: true, specialties: data.specialties });
    } catch (e) { safeError(res, e); }
  });

  // POST /api/tma/voice-booking — ovozdan takliflar (qabul YOZILMAYDI).
  // Ochiq ro'yxatda yo'q, ya'ni Telegram initData talab qilinadi.
  router.post('/voice-booking', async (req, res) => {
    try {
      const { transcribe } = await import('../../ai/orchestrator.js');
      const out = await recognizeBooking(pool, getTenantId(req), req.body, transcribe);
      res.status(out.status).json(out.body);
    } catch (e) { safeError(res, e); }
  });

  // ===== Available slots for TMA — booking.js bilan bir xil hisoblash =====
  router.get('/slots', async (req, res) => {
    try {
      const { doctor_id, date, service_id } = req.query;
      if (!doctor_id || !date) {
        return res.status(400).json({ success: false, error: 'doctor_id va date talab qilinadi' });
      }
      const dateObj = new Date(date + 'T00:00:00');
      if (isNaN(dateObj.getTime())) {
        return res.status(400).json({ success: false, error: 'Sana formati notogri. YYYY-MM-DD ishlating' });
      }
      const tenantId = getTenantId(req);
      const r = await bookingCore.computeSlots(tenantId, doctor_id, date, service_id ? [service_id] : []);
      const dayOfWeek = dateObj.getDay() || 7;
      res.status(r.status).json({ ...r.body, day_name: DAY_NAMES[dayOfWeek] });
    } catch (e) { safeError(res, e); }
  });

  // ===== Book appointment via TMA — booking.js bilan BIR XIL yozuv =====
  router.post('/book', async (req, res) => {
    try {
      const { doctor_id, service_id, patient_name, date, time, payment_method } = req.body;
      const telegram_id = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegram_id) return res.status(401).json({ success: false, error: 'Telegram ID topilmadi' });
      if (!doctor_id || !service_id || !patient_name || !date || !time) {
        return res.status(400).json({ success: false, error: 'doctor_id, service_id, patient_name, date va time talab qilinadi' });
      }

      const scheduledAt = new Date(`${date}T${time}:00`);
      if (isNaN(scheduledAt.getTime())) {
        return res.status(400).json({ success: false, error: 'Sana yoki vaqt formati notogri' });
      }

      // Kartani MAJBURAN ta'minlaymiz: patient_id bo'lmasa bron
      // patient_id=NULL bilan yoziladi va bemorning o'z ro'yxatida ham,
      // "Men keldim"da ham ko'rinmay qoladi. Telefonga client kiritgan
      // qiymatga ishonmaymiz - saqlangan kartadan olamiz.
      const patient = await ensurePatient(telegram_id, req.telegramUser, tenantId);

      await bookingCore.handleCreate(req, res, tenantId, {
        patient_name,
        phone: patient?.phone || null,
        patient_id: patient?.id || null,
        doctor_id,
        service_id,
        scheduled_at: scheduledAt.toISOString(),
        payment_method: payment_method === 'online' ? 'online' : 'cashier',
        source: 'telegram',
        telegram_id,
      });
    } catch (e) {
      if (e?.code === '23505' && e?.constraint === 'bookings_active_slot_unique') {
        return res.status(409).json({ success: false, error: 'Bu vaqt allaqachon band qilingan' });
      }
      safeError(res, e);
    }
  });

  // Klinikaning yagona to'lov QR'i — mini app "Onlayn" tanlanganda ko'rsatadi
  router.get('/payment-qr', async (req, res) => {
    try {
      const rows = await q(
        "SELECT value FROM clinic_settings WHERE tenant_id = $1 AND key = 'payment_qr_url'",
        [getTenantId(req)]
      );
      res.json({ success: true, payment_qr_url: rows[0]?.value || null });
    } catch (e) { safeError(res, e); }
  });

  // ===== Men keldim — Telegram identifikatori orqali, kod kiritish shart emas =====
  // Kiosk/registratura kirish kodi so'raydi, chunki ularda bemor kim ekani
  // noma'lum. Bu yerda esa Telegram initData allaqachon tasdiqlangan —
  // shuning uchun bemorning BUGUNGI, hali kelmagan eng yaqin bronini
  // to'g'ridan-to'g'ri belgilaymiz.
  router.post('/checkin', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      if (!telegramId) return res.status(401).json({ success: false, error: 'Telegram ID topilmadi' });
      const patient = await ensurePatient(telegramId, req.telegramUser, req.tenant_id);
      if (!patient) return res.status(404).json({ success: false, error: 'Bemor kartasi topilmadi' });

      let appointmentId = req.body?.appointment_id || null;
      if (!appointmentId) {
        const next = await qGet(
          `SELECT id FROM appointments
            WHERE tenant_id = $1 AND patient_id = $2
              AND scheduled_at::date = CURRENT_DATE
              AND status IN ('scheduled', 'confirmed')
              AND arrived_at IS NULL
            ORDER BY scheduled_at ASC LIMIT 1`,
          [patient.tenant_id, patient.id]
        );
        if (!next) return res.status(404).json({ success: false, error: 'Bugungi faol bron topilmadi' });
        appointmentId = next.id;
      }

      const r = await checkInAppointment(pool, {
        tenantId: patient.tenant_id,
        appointmentId,
        source: 'telegram',
      });
      res.json({ success: true, already: r.already, queue_position: r.queue_position ?? null, appointment: r.appointment });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ success: false, error: e.message, code: e.code });
      safeError(res, e);
    }
  });

  // ===== My appointments — appointments jadvalidan, registratura ko'rgani bilan bir xil =====
  router.get('/my-appointments', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      const tenantId = getTenantId(req);
      if (!telegramId) return res.json({ success: true, appointments: [] });

      const patient = await getPatientByTelegram(telegramId);
      if (!patient) return res.json({ success: true, appointments: [] });

      const rows = await q(
        `SELECT a.id, a.access_code, a.status, a.payment_status, a.scheduled_at, a.arrived_at,
                a.amount::float8 AS amount, a.doctor_name, d.specialty, d.specialization,
                s.name AS service_name
           FROM appointments a
           LEFT JOIN doctors d ON d.id = a.doctor_id AND d.tenant_id = a.tenant_id
           LEFT JOIN services_catalog s ON s.id = a.service_id AND s.tenant_id = a.tenant_id
          WHERE a.tenant_id = $1 AND a.patient_id = $2
          ORDER BY a.scheduled_at DESC LIMIT 20`,
        [patient.tenant_id, patient.id]
      );

      const appointments = rows.map((r) => ({
        id: r.id,
        access_code: r.access_code,
        doctor_name: r.doctor_name,
        specialty: r.specialty || r.specialization,
        service_name: r.service_name,
        status: r.status,
        arrived: !!r.arrived_at,
        payment_status: r.payment_status,
        amount: r.amount,
        appointment_date: r.scheduled_at,
        appointment_time: clinicTime(r.scheduled_at),
      }));

      res.json({ success: true, appointments });
    } catch (e) { safeError(res, e); }
  });


  // ─── AZIZA AI — Shaxsiy AI Akusherka Endpointlari ──────────
  // Yozma va ovozli savol uchun bitta yo'l: muddatni aniqlash → javob.
  async function answerAziza(req, message) {
    const context = req.body?.pregnancy_context || {};
    const tenantId = getTenantId(req);
    const telegramId = getTelegramId(req);
    const known = telegramId && telegramId !== 'guest';
    const [patient, profile] = known
      ? [await getPatientByTelegram(telegramId), await getAzizaProfile(telegramId, tenantId)]
      : [null, null];

    const stated = statedOwnWeek(message);
    // Shu hafta allaqachon yozilgan bo'lsa, aniqroq sana ustiga yozilmaydi
    if (stated && stated !== profile?.week) await savePregnancy(telegramId, tenantId, lmpFromWeeks(stated));
    const week = stated || profile?.week || Number(context.weeks) || null;

    const user = req.telegramUser || {};
    const result = await midwifeAgent.handler({
      message,
      pregnancy_context: { weeks: week },
      patient_info: {
        name: [patient?.first_name, patient?.last_name].filter(Boolean).join(' ') || user.first_name || 'Bemor (Mehmon)',
        username: user.username ? `@${user.username}` : (known ? `ID: ${telegramId}` : ''),
        phone: patient?.phone || '',
      },
      clinic_doctors: await getActiveClinicDoctors(tenantId),
      clinic_id: req.clinic_code,
      tenant_id: tenantId,
    });
    if (result.unanswered) {
      await saveUnanswered(pool, tenantId, message).catch((e) => console.warn('[AZIZA] savol saqlanmadi:', e.message));
    }
    const { speech, ...reply } = result;
    return { success: true, ...reply, audio_id: await findClip(speech) };
  }

  router.post('/aziza/chat', async (req, res) => {
    try {
      const message = String(req.body?.message || '').trim().slice(0, 1000);
      if (!message) return res.status(400).json({ success: false, error: 'Xabar matni talab qilinadi' });
      res.json(await answerAziza(req, message));
    } catch (e) { safeError(res, e); }
  });

  // Matndan Markdown belgilarini tozalash (TTS ovoz ravon chiqishi uchun)
  function stripMarkdownForTts(text) {
    if (!text) return '';
    return text
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .replace(/\[(.*?)\]\(.*?\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(\*|_)(.*?)\1/g, '$2')
      .replace(/^\s*[-+*]\s+/gm, '')
      .replace(/^\s*\d+\.\s+/gm, '')
      .replace(/^\s*>\s+/gm, '')
      .replace(/tel:\S+/g, '')
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Ovozli savol. Audio saqlanmaydi, matni logga yozilmaydi.
  router.post('/aziza/voice', async (req, res) => {
    try {
      const { buffer, filename } = decodeAudio(req.body?.audio_base64);
      if (!buffer.length) return res.status(400).json({ success: false, error: "Ovoz bo'sh" });
      if (buffer.length > MAX_AUDIO_BYTES) return res.status(413).json({ success: false, error: 'Yozuv juda uzun' });

      const { transcribe } = await import('../../ai/orchestrator.js');
      const stt = await transcribe(buffer, filename, { language: 'uz' });
      if (stt.error && !stt.text) {
        console.warn(`[AZIZA] STT xatosi: ${stt.error}`);
        return res.status(503).json({ success: false, error: "Ovozni tanib bo'lmadi, savolingizni yozib yuboring" });
      }
      const text = String(stt.text || '').trim().slice(0, 1000);
      if (!text) return res.status(422).json({ success: false, error: 'Ovoz eshitilmadi, qayta ayting' });
      res.json({ user_text: text, ...(await answerAziza(req, text)) });
    } catch (e) { safeError(res, e); }
  });

  router.post('/aziza/tts', async (req, res) => {
    try {
      const { text, voice } = req.body || {};
      if (!text) {
        return res.status(400).json({ success: false, error: "Matn talab qilinadi" });
      }

      const cleanText = stripMarkdownForTts(text).slice(0, 600);

      // Faqat klinikadagi OmniVoice (tts-client). Bemor matni bulutga
      // (Edge-TTS) CHIQMAYDI. Klinika ovozi TTS_VOICE env orqali tanlanadi;
      // mijoz yuborgan `voice` (eski Edge ovoz nomi) e'tiborsiz.
      if (!isTtsEnabled()) {
        return res.status(503).json({ success: false, code: 'TTS_DISABLED', error: 'TTS xizmati ulanmagan' });
      }
      const audioBuf = await synthesize(cleanText, { voice: process.env.TTS_VOICE || null });
      if (!audioBuf) {
        return res.status(502).json({ success: false, error: 'TTS sintez xatosi' });
      }
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', audioBuf.length);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.end(audioBuf);
    } catch (e) {
      safeError(res, e);
    }
  });

  // Oldindan yozilgan ovoz (aziza-voice.js). Ichida faqat umumiy matn, bemor ma'lumoti yo'q.
  router.get('/aziza/audio/:id', async (req, res) => {
    try {
      const buf = await readClip(req.params.id);
      if (!buf) return res.status(404).json({ success: false, error: 'Ovoz topilmadi' });
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.send(buf);
    } catch (e) { safeError(res, e); }
  });

  // Eng yaqin bo'sh vaqtlar: so'ralgan kun to'la yoki dam olish kuni bo'lsa, keyingisi
  router.get('/aziza/availability', async (req, res) => {
    try {
      const { doctor_id: doctorId, service_id: serviceId, date, time } = req.query;
      if (!isUuid(doctorId) || !isUuid(serviceId)) return res.status(400).json({ success: false, error: 'Shifokor va xizmat talab qilinadi' });
      const today = todayInTashkent();
      const from = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) && !Number.isNaN(Date.parse(date)) && date > today ? date : today;
      for (let i = 0; i < 14; i += 1) {
        const day = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
        const r = await bookingCore.computeSlots(getTenantId(req), doctorId, day, [serviceId]);
        if (r.status !== 200) return res.status(r.status).json(r.body);
        const free = r.body.slots.filter((s) => s.available).map((s) => s.time);
        if (!free.length) continue;
        const min = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
        const want = /^\d{2}:\d{2}$/.test(String(time)) ? min(time) : null;
        const slots = want === null
          ? free.slice(0, 6)
          : [...free].sort((a, b) => Math.abs(min(a) - want) - Math.abs(min(b) - want)).slice(0, 6).sort();
        return res.json({ success: true, date: day, slots, moved: Boolean(date) && day !== date });
      }
      res.json({ success: true, date: null, slots: [] });
    } catch (e) { safeError(res, e); }
  });

  // Muddat va eslatma sozlamasi — faqat Telegram imzosi bilan (mehmonda saqlanmaydi)
  router.get('/aziza/profile', async (req, res) => {
    try {
      res.json({ success: true, profile: await getAzizaProfile(getTelegramId(req), getTenantId(req)) });
    } catch (e) { safeError(res, e); }
  });

  router.post('/aziza/reminders', async (req, res) => {
    try {
      const telegramId = getTelegramId(req);
      if (!telegramId || telegramId === 'guest') {
        return res.status(401).json({ success: false, error: 'Eslatma uchun ilovani Telegram ichida oching' });
      }
      const enabled = req.body?.enabled === true;
      const profile = await getAzizaProfile(telegramId, getTenantId(req));
      if (enabled && !profile?.lmp_date) {
        return res.status(400).json({ success: false, error: 'Avval homiladorlik haftangizni kiriting' });
      }
      await q('UPDATE telegram_users SET aziza_reminders = $1 WHERE telegram_id = $2 AND tenant_id = $3', [enabled, telegramId, getTenantId(req)]);
      res.json({ success: true, enabled });
    } catch (e) { safeError(res, e); }
  });

  // Haftani hisoblash; `save: true` bo'lsa (ayol o'zi kiritdi) kartaga ham yoziladi
  router.post('/aziza/calculate-week', async (req, res) => {
    try {
      const { weeks, save } = req.body || {};
      let lmp = req.body?.lmp_date;
      if (!lmp && Number(weeks) >= 1 && Number(weeks) <= 42) lmp = lmpFromWeeks(Number(weeks));
      if (!lmp) return res.status(400).json({ success: false, error: 'Oxirgi hayz sanasi (lmp_date) yoki hafta talab qilinadi' });
      const day = String(lmp).slice(0, 10);
      const data = gestationDays(day, todayInTashkent()) == null ? null : calculateGestationalAge(day);
      if (!data) return res.status(400).json({ success: false, error: "Sana noto'g'ri: homiladorlik 0–42 hafta oralig'ida bo'lishi kerak" });
      const saved = save === true && await savePregnancy(getTelegramId(req), getTenantId(req), day);
      res.json({ success: true, ...data, lmp_date: day, saved });
    } catch (e) { safeError(res, e); }
  });

  router.get('/aziza/weeks', (req, res) => {
    res.json({ success: true, weeks: PREGNANCY_WEEKS_DATA });
  });

  // Bilim bazasini tahrirlash faqat login bilan: /api/v1/aziza (shifokor), /api/v1/admin/aziza-kb.
  return router;
}