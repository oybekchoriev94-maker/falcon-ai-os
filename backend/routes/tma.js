import { midwifeAgent, calculateGestationalAge, PREGNANCY_WEEKS_DATA, sendClinicEmergencyAlert, extractPregnancyWeek } from '../../ai/agents/midwife-agent.js';
import { normalizeNumbersInText } from '../services/itn-normalizer.js';
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { safeError } from '../services/safe-error.js';
import { verifyTelegramInitData } from '../shared.js';
import { checkInAppointment } from '../services/appointment-checkin.js';
import { generateMrn } from '../services/patient-store.js';
import { listConsultations } from '../services/consultation-catalog.js';
import { recognizeBooking } from '../services/voice-booking.js';
import { bindTenantDbContext } from '../request-tenant-context.js';
import { isTtsEnabled, synthesize } from '../services/tts-client.js';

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
      req.telegramUser = { id: req.headers['x-telegram-id'] || 'guest' };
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
    return qGet('SELECT id, tenant_id, first_name, last_name, phone, pregnancy_weeks, lmp_date, edd_date, pregnancy_updated_at FROM patients WHERE telegram_id = $1', [telegramId]);
  }

  // Bemorning homila muddatini (haftasini) avtomatik saqlash va sinxronlash (LTV poydevori)
  async function syncPatientPregnancyWeek(telegramId, tenantId, detectedWeek) {
    if (!telegramId || telegramId === 'guest' || !detectedWeek) return null;
    try {
      const today = new Date();
      const lmpDate = new Date(today.getTime() - detectedWeek * 7 * 86400 * 1000).toISOString().slice(0, 10);
      const eddDate = new Date(today.getTime() + (280 - detectedWeek * 7) * 86400 * 1000).toISOString().slice(0, 10);

      await q(
        `UPDATE patients
         SET pregnancy_weeks = $1, lmp_date = $2, edd_date = $3, pregnancy_updated_at = NOW()
         WHERE telegram_id = $4 AND tenant_id = $5`,
        [detectedWeek, lmpDate, eddDate, telegramId, tenantId]
      );
      await q(
        `UPDATE telegram_users
         SET pregnancy_weeks = $1, lmp_date = $2, edd_date = $3, pregnancy_updated_at = NOW()
         WHERE telegram_id = $4 AND tenant_id = $5`,
        [detectedWeek, lmpDate, eddDate, telegramId, tenantId]
      );
      console.log(`[AZIZA LTV] Homila muddati saqlandi: ${detectedWeek}-hafta (TG: ${telegramId}, Tenant: ${tenantId})`);
      return { weeks: detectedWeek, lmp_date: lmpDate, edd_date: eddDate };
    } catch (err) {
      console.warn('[AZIZA LTV SYNC ERROR]:', err.message);
      return null;
    }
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
        "SELECT id, tenant_id, first_name, last_name, phone, birth_date, telegram_id, pregnancy_weeks, lmp_date, edd_date, pregnancy_updated_at, created_at FROM patients WHERE tenant_id = $1 AND telegram_id = $2",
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
        appointment_time: new Date(r.scheduled_at).toISOString().slice(11, 16),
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
        appointment_time: new Date(r.scheduled_at).toISOString().slice(11, 16),
      }));

      res.json({ success: true, appointments });
    } catch (e) { safeError(res, e); }
  });


  // ─── AZIZA AI — Shaxsiy AI Akusherka Endpointlari ──────────
  router.post('/aziza/chat', async (req, res) => {
    try {
      const { message, history, pregnancy_context } = req.body || {};
      if (!message) {
        return res.status(400).json({ success: false, error: "Xabar matni talab qilinadi" });
      }

      const tenantId = getTenantId(req);
      const clinicDoctors = await getActiveClinicDoctors(tenantId);

      const telegramId = getTelegramId(req);
      let patient = null;
      if (telegramId && telegramId !== 'guest') {
        try { patient = await getPatientByTelegram(telegramId); } catch (_) {}
      }

      // Homiladorlik haftasini xabardan aniqlash va bazaga sinxronlash
      const detectedWeek = extractPregnancyWeek(message);
      let effectiveWeek = pregnancy_context?.weeks || null;
      let effectiveLmp = pregnancy_context?.lmp_date || null;

      if (detectedWeek) {
        effectiveWeek = detectedWeek;
        const synced = await syncPatientPregnancyWeek(telegramId, tenantId, detectedWeek);
        if (synced) effectiveLmp = synced.lmp_date;
      } else if (!effectiveWeek && patient?.pregnancy_weeks) {
        effectiveWeek = patient.pregnancy_weeks;
        effectiveLmp = patient.lmp_date;
      } else if (!effectiveWeek && telegramId && telegramId !== 'guest') {
        try {
          const tgU = await qGet('SELECT pregnancy_weeks, lmp_date FROM telegram_users WHERE telegram_id = $1 AND tenant_id = $2', [telegramId, tenantId]);
          if (tgU?.pregnancy_weeks) {
            effectiveWeek = tgU.pregnancy_weeks;
            effectiveLmp = tgU.lmp_date;
          }
        } catch (_) {}
      }

      let calcTrimester = pregnancy_context?.trimester || 1;
      if (effectiveWeek) {
        if (effectiveWeek >= 13 && effectiveWeek <= 27) calcTrimester = 2;
        else if (effectiveWeek >= 28) calcTrimester = 3;
        else calcTrimester = 1;
      }

      const activePregnancyContext = {
        ...(pregnancy_context || {}),
        weeks: effectiveWeek,
        trimester: calcTrimester,
        lmp_date: effectiveLmp,
        first_name: patient?.first_name || req.telegramUser?.first_name || 'Ona'
      };

      const patientInfo = {
        name: [patient?.first_name, patient?.last_name].filter(Boolean).join(' ') || req.telegramUser?.first_name || 'Bemor (Mehmon)',
        username: req.telegramUser?.username ? `@${req.telegramUser.username}` : (req.telegramUser?.id ? `ID: ${req.telegramUser.id}` : ''),
        phone: patient?.phone || ''
      };

      const result = await midwifeAgent.handler({
        message,
        history: history || [],
        pregnancy_context: activePregnancyContext,
        patient_info: patientInfo,
        clinic_doctors: clinicDoctors,
        clinic_id: req.headers['x-clinic-code'] || 'oqtosh',
        tenant_id: tenantId
      });
      res.json({ success: true, saved_pregnancy_week: effectiveWeek, ...result });
    } catch (e) {
      safeError(res, e);
    }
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

  // Ovozni transkripsiya qilish (1-urinish: Klinika GPU-STT 2500ms timeout; 2-urinish: Groq Whisper)
  async function transcribeAzizaAudio(audioBuffer, filename = 'voice.webm', mimeType = 'audio/webm') {
    const gpuUrls = [
      process.env.GPU_STT_URL || 'http://host.docker.internal:8081',
      'http://172.17.0.1:8081',
      'http://localhost:8081'
    ];

    // 1-URINISH: Klinika GPU-STT (Reverse Tunnel orqali)
    for (const baseUrl of gpuUrls) {
      try {
        const form = new FormData();
        form.append('file', new Blob([audioBuffer], { type: mimeType }), filename);
        form.append('language', 'uz');

        const res = await fetch(`${baseUrl}/transcribe`, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(2500)
        });

        if (res.ok) {
          const data = await res.json();
          if (data?.text) {
            console.log(`[AZIZA STT] GPU-STT muvaffaqiyatli transkripsiya qildi (${baseUrl}, ${filename}): "${data.text}"`);
            return { text: normalizeNumbersInText(data.text), provider: 'clinic-gpu-stt' };
          }
        }
      } catch (err) {
        console.warn(`[AZIZA STT] GPU-STT (${baseUrl}) xatosi yoki 2.5s timeout: ${err.message}`);
      }
    }

    // 2-URINISH: Groq Whisper (whisper-large-v3) Fallback
    const groqKey = process.env.GROQ_API_KEY;
    if (groqKey && groqKey !== '***') {
      try {
        console.log(`[AZIZA STT] Groq Whisper (whisper-large-v3) fallback ga o'tilmoqda (${filename}, ${mimeType})...`);
        const form = new FormData();
        form.append('file', new Blob([audioBuffer], { type: mimeType }), filename);
        form.append('model', 'whisper-large-v3');
        form.append('language', 'uz');

        const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${groqKey}`,
            'User-Agent': 'Mozilla/5.0 (compatible; FalconAI/1.0)'
          },
          body: form,
          signal: AbortSignal.timeout(10000)
        });

        if (res.ok) {
          const data = await res.json();
          if (data?.text) {
            console.log(`[AZIZA STT] Groq Whisper transkripsiya qildi: "${data.text}"`);
            return { text: normalizeNumbersInText(data.text), provider: 'groq-whisper' };
          }
        } else {
          const errBody = await res.text().catch(() => '');
          console.error(`[AZIZA STT] Groq Whisper HTTP ${res.status}: ${errBody}`);
        }
      } catch (err) {
        console.error('[AZIZA STT] Groq Whisper xatosi:', err.message);
      }
    }

    return { text: '', error: 'Ovoz aniqlanmadi' };
  }

  // Vision tahlil: UZI yoki laboratoriya tahlilini Groq Vision (qwen/qwen3.8-27b) orqali o'rganish
  async function analyzeAzizaVisionDocument({ imageBase64, imageUrl, documentType, textContent, patientInfo, pregnancyContext, clinicDoctors = [] }) {
    const groqKey = process.env.GROQ_API_KEY;
    if (!groqKey) {
      throw new Error("Vision tahlili uchun GROQ_API_KEY sozlanmagan");
    }

    const doctorsListText = clinicDoctors.length > 0
      ? clinicDoctors.map(d => `- ID: "${d.id}", Ismi: "${d.full_name || d.first_name}", Mutaxassisligi: "${d.specialty || 'Shifokor'}"`).join('\n')
      : `- ID: "default", Ismi: "Navbatchi Akusher-ginekolog", Mutaxassisligi: "Akusher-ginekolog"`;

    const systemPrompt = `Siz "Aziza AI" — Oqtosh Klinikasi ("Gulnigor Shifomed" XK) virtual akusherkasisiz.
Bemor homilador ayol UZI xulosasi yoki laboratoriya tahlili rasmini yubordi.
Ushbu rasm/hujjatni diqqat bilan o'rganib, undagi asosiy ko'rsatkichlarni (homila o'lchamlari BPR/KTR, suv miqdori, yo'ldosh joylashuvi yoki gemoglobin, oqsil, leykotsitlar) bo'lajak onaga mehrli, tinchlantiruvchi va tushunarli tilda izohlab bering.

QAT'IY TIBBIY QOIDALAR (BUZISH MUTLAQO TAQIQLANADI):
1. ANIQ TASHXIS QO'YISH VA ANIQ DORI/VITAMIN NOMI VA DOZASINI TAVSIYA QILISH QAT'IYAN TAQIQLANADI! (Hech qachon dori yoki vitamin nomini yozmang, faqat "shifokoringiz bilan maslahatlashing" deb uqtiring).
2. KLINIKA SHIFOKORLARI RO'YXATI:
${doctorsListText}
Tahlil turiga qarab (UZI skrining bo'lsa — UZI mutaxassisini; homiladorlik nazorati bo'lsa — Akusher-ginekologni) ro'yxatdagi eng mos shifokor(lar)ni tavsiya qiling.
3. TRIAJ (urgency):
  * "red": Agar xulosada homila xavfi (suvsizlik, retroxorial gematoma, yurak urishi pastligi yoki yo'qligi, og'ir preeklampsiya) ko'rinsa;
  * "yellow": Ko'rsatkichlar me'yordan biroz og'ishgan bo'lsa yoki navbatdagi skrining ko'rigi zarur bo'lsa;
  * "green": Barcha ko'rsatkichlar homiladorlik muddatiga to'liq mos va me'yorda bo'lsa.
4. Javobni FAQAT quyidagi JSON formatida qaytaring:
{
  "reply": "Onajonga mehrli, tushunarli izoh (aniq dori/dozalarsiz)",
  "urgency": "green | yellow | red",
  "suggest_appointment": true,
  "appointment_doctor_id": "yuqoridagi ro'yxatdan shifokor ID si yoki null",
  "appointment_doctor": "shifokor ismi yoki null",
  "appointment_specialty": "mutaxassisligi yoki null",
  "reason": "Ko'rik tavsiya qilish sababi",
  "suggested_actions": ["Tinchlaning va dam oling", "Shifokor ko'rigiga yoziling"]
}`;

    let finalImgUrl = imageUrl;
    if (!finalImgUrl && imageBase64) {
      finalImgUrl = imageBase64.startsWith('data:') ? imageBase64 : `data:image/jpeg;base64,${imageBase64}`;
    }

    const userContent = [
      { type: 'text', text: `Hujjat turi: ${documentType || 'UZI / Laboratoriya tahlili'}. ${textContent ? 'Izoh: ' + textContent : ''}\nIltimos, ushbu tahlilni homiladorlik nuqtai nazaridan tekshirib bering.` }
    ];
    if (finalImgUrl) {
      userContent.push({ type: 'image_url', image_url: { url: finalImgUrl } });
    }

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FalconAI/1.0)',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${groqKey}`
      },
      body: JSON.stringify({
        model: 'qwen/qwen3.8-27b',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ],
        temperature: 0.1,
        response_format: { type: 'json_object' }
      }),
      signal: AbortSignal.timeout(30000)
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Groq Vision HTTP ${res.status}: ${errText}`);
    }

    const data = await res.json();
    const rawContent = data.choices?.[0]?.message?.content || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawContent);
    } catch (_) {
      parsed = { reply: rawContent, urgency: 'green', suggest_appointment: false };
    }

    // RED bayroq aniqlanganda darhol Telegram alert
    if (parsed.urgency === 'red') {
      void sendClinicEmergencyAlert({
        patientInfo,
        gestationalWeek: pregnancyContext?.weeks,
        userMsg: `[UZI / Tahlil rasmi tahlilida RED Flag]: ${parsed.reason || parsed.reply?.slice(0, 150)}`
      }).catch(err => console.error('[AZIZA VISION RED ALERT ERROR]:', err));
    }

    return parsed;
  }

  router.post('/aziza/voice', async (req, res) => {
    try {
      const { audio_base64, message, text, audio_url, history, pregnancy_context } = req.body || {};
      let userText = message || text || '';
      let sttProvider = null;

      if (audio_base64) {
        const mimeMatch = String(audio_base64).match(/^data:([^;]+);base64,/i);
        const detectedMime = (mimeMatch ? mimeMatch[1] : '').toLowerCase();
        const cleanB64 = String(audio_base64).replace(/^data:[^;]+;base64,/i, '').trim();
        const audioBuf = Buffer.from(cleanB64, 'base64');

        if (!audioBuf || audioBuf.length === 0) {
          return res.status(400).json({ success: false, error: "Audio ma'lumotlari bo'sh (0 bayt)" });
        }

        let ext = 'webm';
        let mimeType = 'audio/webm';
        if (detectedMime.includes('mp4') || detectedMime.includes('m4a') || detectedMime.includes('aac')) {
          ext = 'm4a';
          mimeType = 'audio/mp4';
        } else if (detectedMime.includes('wav')) {
          ext = 'wav';
          mimeType = 'audio/wav';
        } else if (detectedMime.includes('ogg')) {
          ext = 'ogg';
          mimeType = 'audio/ogg';
        } else {
          // Binarlardan tekshirish (iOS Safari ba'zan data:video/mp4 yuboradi yoki MIME yo'q)
          if (audioBuf.length >= 8) {
            const magic = audioBuf.subarray(4, 8).toString('ascii');
            if (magic === 'ftyp') {
              ext = 'm4a';
              mimeType = 'audio/mp4';
            } else if (audioBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
              ext = 'wav';
              mimeType = 'audio/wav';
            } else if (audioBuf.subarray(0, 4).toString('hex') === '1a45dfa3') {
              ext = 'webm';
              mimeType = 'audio/webm';
            }
          }
        }

        const filename = `voice.${ext}`;
        console.log(`[AZIZA VOICE] Qabul qilindi: ${audioBuf.length} bayt, MIME: ${detectedMime || 'noma\'lum'} -> ${mimeType} (${filename})`);

        const sttRes = await transcribeAzizaAudio(audioBuf, filename, mimeType);
        if (!sttRes.text) {
          return res.status(400).json({ success: false, error: sttRes.error || "Ovoz aniqlanmadi" });
        }
        userText = sttRes.text;
        sttProvider = sttRes.provider;
      }

      if (!userText && !audio_url) {
        return res.status(400).json({ success: false, error: "Ovozli xabar yoki matn talab qilinadi" });
      }

      const tenantId = getTenantId(req);
      const clinicDoctors = await getActiveClinicDoctors(tenantId);

      const telegramId = getTelegramId(req);
      let patient = null;
      if (telegramId && telegramId !== 'guest') {
        try { patient = await getPatientByTelegram(telegramId); } catch (_) {}
      }

      // Homiladorlik haftasini audio matnidan aniqlash va bazaga sinxronlash
      const textToScan = userText || '';
      const detectedWeek = extractPregnancyWeek(textToScan);
      let effectiveWeek = pregnancy_context?.weeks || null;
      let effectiveLmp = pregnancy_context?.lmp_date || null;

      if (detectedWeek) {
        effectiveWeek = detectedWeek;
        const synced = await syncPatientPregnancyWeek(telegramId, tenantId, detectedWeek);
        if (synced) effectiveLmp = synced.lmp_date;
      } else if (!effectiveWeek && patient?.pregnancy_weeks) {
        effectiveWeek = patient.pregnancy_weeks;
        effectiveLmp = patient.lmp_date;
      } else if (!effectiveWeek && telegramId && telegramId !== 'guest') {
        try {
          const tgU = await qGet('SELECT pregnancy_weeks, lmp_date FROM telegram_users WHERE telegram_id = $1 AND tenant_id = $2', [telegramId, tenantId]);
          if (tgU?.pregnancy_weeks) {
            effectiveWeek = tgU.pregnancy_weeks;
            effectiveLmp = tgU.lmp_date;
          }
        } catch (_) {}
      }

      let calcTrimester = pregnancy_context?.trimester || 1;
      if (effectiveWeek) {
        if (effectiveWeek >= 13 && effectiveWeek <= 27) calcTrimester = 2;
        else if (effectiveWeek >= 28) calcTrimester = 3;
        else calcTrimester = 1;
      }

      const activePregnancyContext = {
        ...(pregnancy_context || {}),
        weeks: effectiveWeek,
        trimester: calcTrimester,
        lmp_date: effectiveLmp,
        first_name: patient?.first_name || req.telegramUser?.first_name || 'Ona'
      };

      const patientInfo = {
        name: [patient?.first_name, patient?.last_name].filter(Boolean).join(' ') || req.telegramUser?.first_name || 'Bemor (Mehmon)',
        username: req.telegramUser?.username ? `@${req.telegramUser.username}` : (req.telegramUser?.id ? `ID: ${req.telegramUser.id}` : ''),
        phone: patient?.phone || ''
      };

      const result = await midwifeAgent.handler({
        message: userText || `[Ovozli xabar: ${audio_url}]`,
        history: history || [],
        pregnancy_context: activePregnancyContext,
        patient_info: patientInfo,
        clinic_doctors: clinicDoctors,
        clinic_id: req.headers['x-clinic-code'] || 'oqtosh',
        tenant_id: tenantId,
        is_voice: true
      });
      res.json({ success: true, user_text: userText, stt_provider: sttProvider, saved_pregnancy_week: effectiveWeek, ...result });
    } catch (e) {
      safeError(res, e);
    }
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

  router.post('/aziza/analyze-document', async (req, res) => {
    try {
      const { document_type, text_content, image_url, image_base64, history, pregnancy_context } = req.body || {};
      if (!text_content && !image_url && !image_base64) {
        return res.status(400).json({ success: false, error: "Hujjat matni yoki rasmi talab qilinadi" });
      }

      const tenantId = getTenantId(req);
      const clinicDoctors = await getActiveClinicDoctors(tenantId);

      const telegramId = getTelegramId(req);
      let patient = null;
      if (telegramId && telegramId !== 'guest') {
        try { patient = await getPatientByTelegram(telegramId); } catch (_) {}
      }

      const patientInfo = {
        name: [patient?.first_name, patient?.last_name].filter(Boolean).join(' ') || req.telegramUser?.first_name || 'Bemor (Mehmon)',
        username: req.telegramUser?.username ? `@${req.telegramUser.username}` : (req.telegramUser?.id ? `ID: ${req.telegramUser.id}` : ''),
        phone: patient?.phone || ''
      };

      if (image_base64 || image_url) {
        const visionResult = await analyzeAzizaVisionDocument({
          imageBase64: image_base64,
          imageUrl: image_url,
          documentType: document_type,
          textContent: text_content,
          patientInfo,
          pregnancyContext: pregnancy_context,
          clinicDoctors
        });
        return res.json({ success: true, ...visionResult });
      }

      const docPrompt = `[Bemor yuborgan tibbiy hujjat: ${document_type || "UZI / Laboratoriya tahlili"}]\nMatni / Tavsifi: ${text_content}\nIltimos, ushbu tahlilni homiladorlik nuqtai nazaridan tushuntirib bering va agar ko'rik zarur bo'lsa, mos mutaxassisni tavsiya qiling.`;

      const result = await midwifeAgent.handler({
        message: docPrompt,
        history: history || [],
        pregnancy_context: pregnancy_context || {},
        patient_info: patientInfo,
        clinic_doctors: clinicDoctors
      });
      res.json({ success: true, ...result });
    } catch (e) {
      safeError(res, e);
    }
  });

  router.post('/aziza/calculate-week', (req, res) => {
    try {
      let { lmp_date, weeks } = req.body || {};
      if (!lmp_date && weeks) {
        const d = new Date(Date.now() - Number(weeks) * 7 * 86400 * 1000);
        lmp_date = d.toISOString().slice(0, 10);
      }
      if (!lmp_date) {
        return res.status(400).json({ success: false, error: "Oxirgi hayz sanasi (lmp_date) yoki hafta talab qilinadi" });
      }
      const data = calculateGestationalAge(lmp_date);
      if (!data) {
        return res.status(400).json({ success: false, error: "Noto'g'ri sana formati" });
      }
      res.json({ success: true, ...data });
    } catch (e) {
      safeError(res, e);
    }
  });

  router.get('/aziza/weeks', (req, res) => {
    res.json({ success: true, weeks: PREGNANCY_WEEKS_DATA });
  });

  // ==========================================
  // AZIZA AI KNOWLEDGE BASE (RAG CRUD)
  // ==========================================
  router.get(['/aziza/kb', '/admin/aziza-kb'], async (req, res) => {
    try {
      const { category, is_active, q: searchQ, limit = 50, offset = 0 } = req.query;
      let conditions = [];
      let params = [];
      let idx = 1;

      if (category) {
        conditions.push(`category = $${idx++}`);
        params.push(category);
      }
      if (is_active !== undefined) {
        conditions.push(`is_active = $${idx++}`);
        params.push(is_active === 'true' || is_active === true);
      }
      if (searchQ) {
        conditions.push(`(title ILIKE $${idx} OR content ILIKE $${idx} OR $${idx+1}::text = ANY(keywords))`);
        params.push(`%${searchQ}%`);
        params.push(searchQ);
        idx += 2;
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const queryParams = [...params, Number(limit), Number(offset)];

      const items = await q(`
        SELECT id, clinic_id, category, title, keywords, content, triage_hint, is_active, created_at, updated_at
        FROM aziza_knowledge_base
        ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${idx++} OFFSET $${idx++}
      `, queryParams);

      const countRes = await qGet(`
        SELECT COUNT(*) as total FROM aziza_knowledge_base ${whereClause}
      `, params);

      res.json({ success: true, items, total: Number(countRes?.total || 0) });
    } catch (e) {
      safeError(res, e);
    }
  });

  router.post(['/aziza/kb', '/admin/aziza-kb'], async (req, res) => {
    try {
      const { category, title, keywords, content, triage_hint, clinic_id = 'oqtosh', is_active = true } = req.body || {};
      if (!category || !title || !content) {
        return res.status(400).json({ success: false, error: 'category, title va content maydonlari majburiy' });
      }

      const kwArray = Array.isArray(keywords)
        ? keywords
        : (typeof keywords === 'string' ? keywords.split(',').map(s => s.trim()).filter(Boolean) : []);

      const validTriage = ['green', 'yellow', 'red'].includes(triage_hint) ? triage_hint : null;

      const newItem = await qGet(`
        INSERT INTO aziza_knowledge_base (clinic_id, category, title, keywords, content, triage_hint, is_active)
        VALUES ($1, $2, $3, $4::TEXT[], $5, $6, $7)
        RETURNING id, clinic_id, category, title, keywords, content, triage_hint, is_active, created_at, updated_at
      `, [clinic_id || 'oqtosh', category, title, kwArray, content, validTriage, is_active ?? true]);

      res.status(201).json({ success: true, item: newItem });
    } catch (e) {
      safeError(res, e);
    }
  });

  router.put(['/aziza/kb/:id', '/admin/aziza-kb/:id'], async (req, res) => {
    try {
      const { id } = req.params;
      const { category, title, keywords, content, triage_hint, is_active, clinic_id } = req.body || {};

      const existing = await qGet('SELECT * FROM aziza_knowledge_base WHERE id = $1', [id]);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Bilim bazasi yozuvi topilmadi' });
      }

      const kwArray = keywords !== undefined
        ? (Array.isArray(keywords) ? keywords : String(keywords).split(',').map(s => s.trim()).filter(Boolean))
        : existing.keywords;

      const validTriage = triage_hint !== undefined
        ? (['green', 'yellow', 'red'].includes(triage_hint) ? triage_hint : null)
        : existing.triage_hint;

      const updated = await qGet(`
        UPDATE aziza_knowledge_base
        SET
          category = COALESCE($1, category),
          title = COALESCE($2, title),
          keywords = $3::TEXT[],
          content = COALESCE($4, content),
          triage_hint = $5,
          is_active = COALESCE($6, is_active),
          clinic_id = COALESCE($7, clinic_id),
          updated_at = NOW()
        WHERE id = $8
        RETURNING id, clinic_id, category, title, keywords, content, triage_hint, is_active, created_at, updated_at
      `, [category || null, title || null, kwArray, content || null, validTriage, is_active !== undefined ? is_active : null, clinic_id || null, id]);

      res.json({ success: true, item: updated });
    } catch (e) {
      safeError(res, e);
    }
  });

  router.delete(['/aziza/kb/:id', '/admin/aziza-kb/:id'], async (req, res) => {
    try {
      const { id } = req.params;
      const existing = await qGet('SELECT id FROM aziza_knowledge_base WHERE id = $1', [id]);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Bilim bazasi yozuvi topilmadi' });
      }

      await q('DELETE FROM aziza_knowledge_base WHERE id = $1', [id]);
      res.json({ success: true, message: 'Yozuv muvaffaqiyatli o\'chirildi', id });
    } catch (e) {
      safeError(res, e);
    }
  });

  return router;
}