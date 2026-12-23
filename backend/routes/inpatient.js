// ============================================================
// FALCON AI OS — Statsionar (Inpatient) Routes
// Palatalar, koykalar, yotqizish, chiqarish, kunlik kuzatuv
// Multi-tenant: tenant_id JWT token dan olinadi
// ============================================================

import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { upsertPatientByPhone } from '../services/patient-store.js';
import { generateForm003Pdf } from '../services/form003Generator.js';
import { saveAlerts, fetchActiveMeds, fetchAllergies } from '../services/alerts.js';
import { vitalAnomaly, drugInteraction } from '../../ai/agents/safety-agents.js';
import { runWithTenantDbContext } from '../request-tenant-context.js';
import { normalizeUzbekNumbers } from '../../ai/core/uz-numbers.js';
import { extractBP, extractVitals } from '../../ai/core/clinical-extract.js';
import { groundScribeResult, groundingWarnings, isStructuredResult } from '../services/scribe-guard.js';
import { sanitizeTemperature, sanitizePulse, sanitizeSaturation, sanitizeRespiration, sanitizeBloodPressure } from '../../ai/utils/medical-values.js';

/** Smena — klinika vaqti bo'yicha (ilgari kechqurungi ovozli obhod ham "ertalab" deb yozilardi) */
export function shiftNow(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', hourCycle: 'h23', timeZone: process.env.TZ || 'Asia/Tashkent',
  }).format(now));
  if (h >= 5 && h < 12) return 'ertalab';
  if (h >= 12 && h < 17) return 'kunduz';
  if (h >= 17 && h < 22) return 'kechqurun';
  return 'tun';
}

// Qo'lda kiritilgan hayotiy ko'rsatkichlar: mantiqsiz qiymat jim qabul qilinmaydi (xato qaytadi).
// Ovozdan kelganda "375 -> 37.5" tuzatish bor, qo'lda yozilganda esa taxmin qilinmaydi.
export function validateManualVitals(b) {
  const out = {};
  const spec = [
    ['temperature', sanitizeTemperature, 'Harorat (34–42 °C)', (v) => Number(v) >= 34 && Number(v) <= 42],
    ['pulse', sanitizePulse, 'Puls (20–250)', () => true],
    ['respiration', sanitizeRespiration, 'Nafas soni (5–60)', () => true],
    ['saturation', sanitizeSaturation, 'Saturatsiya (50–100 %)', () => true],
    ['blood_pressure', sanitizeBloodPressure, 'Qon bosimi (masalan 120/80)', () => true],
  ];
  for (const [key, fn, label, rawOk] of spec) {
    const v = b[key];
    if (v === undefined || v === null || v === '') { out[key] = null; continue; }
    const clean = fn(v);
    if (clean === null || !rawOk(v)) return { error: `${label} mantiqsiz: ${v}` };
    out[key] = clean;
  }
  return { values: out };
}

export default function(pool, authMiddleware, checkRole, upload) {
  const router = Router();

  // ─── DB helperlar ────────────────────────────────────────
  async function q(sql, params = []) {
    const result = await pool.query(sql, params);
    if (/^SELECT/i.test(sql.trim())) return result.rows;
    return result;
  }
  async function qGet(sql, params = []) {
    const result = await pool.query(sql, params);
    return result.rows[0] || null;
  }

  // ─── Clinic ID ni JWT dan olish ─────────────────────────
  function getTenantId(req) {
    return req.user?.tenant_id || req.tenant_id || 'default';
  }

  // ============================================================
  // WARDS (Palatalar)
  // ============================================================

  // GET /api/inpatient/wards — Barcha palatalar ro'yxati
  router.get('/inpatient/wards', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const wards = await q(
        `SELECT w.*,
          (SELECT COUNT(*)::int FROM beds b WHERE b.ward_id = w.id) as total_beds,
          (SELECT COUNT(*)::int FROM beds b WHERE b.ward_id = w.id AND b.status = 'free') as free_beds,
          (SELECT COUNT(*)::int FROM beds b WHERE b.ward_id = w.id AND b.status = 'occupied') as occupied_beds
         FROM wards w WHERE w.tenant_id = $1 ORDER BY w.name`,
        [tenantId]
      );
      res.json({ success: true, data: wards });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // POST /api/inpatient/wards — Yangi palata qo'shish
  router.post('/inpatient/wards', authMiddleware, checkRole('ceo', 'admin'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { name, floor, room_number, bed_count, department } = req.body;
      if (!name) return res.status(400).json({ success: false, error: 'Palata nomi majburiy' });

      const id = uuidv4();
      await q(
        `INSERT INTO wards (id, tenant_id, name, floor, room_number, bed_count, department) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, tenantId, name, floor || null, room_number || null, bed_count || 0, department || null]
      );

      // Avtomatik koykalar yaratish
      const totalBeds = parseInt(bed_count) || 0;
      for (let i = 1; i <= totalBeds; i++) {
        const bedId = uuidv4();
        await q(
          `INSERT INTO beds (id, ward_id, bed_number, tenant_id) VALUES ($1,$2,$3,$4)`,
          [bedId, id, String(i), tenantId]
        );
      }

      res.json({ success: true, data: { id }, message: 'Palata qo\'shildi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // PATCH /inpatient/wards/:id — Palatani tahrirlash
  router.patch('/inpatient/wards/:id', authMiddleware, checkRole('ceo', 'admin'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const ward = await qGet('SELECT * FROM wards WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
      if (!ward) return res.status(404).json({ success: false, error: 'Palata topilmadi' });

      const { name, floor, room_number, bed_count, department, status } = req.body;
      const updates = [];
      const params = [];
      let paramIndex = 1;

      if (name !== undefined) { updates.push(`name = $${paramIndex++}`); params.push(name); }
      if (floor !== undefined) { updates.push(`floor = $${paramIndex++}`); params.push(floor); }
      if (room_number !== undefined) { updates.push(`room_number = $${paramIndex++}`); params.push(room_number); }
      if (department !== undefined) { updates.push(`department = $${paramIndex++}`); params.push(department); }
      if (status !== undefined) { updates.push(`status = $${paramIndex++}`); params.push(status); }

      if (updates.length === 0) return res.status(400).json({ success: false, error: 'O\'zgarish kiritilmadi' });

      params.push(req.params.id);
      await q(`UPDATE wards SET ${updates.join(', ')} WHERE id = $${paramIndex}`, params);

      // Agar bed_count o'zgargan bo'lsa, koykalarni moslash
      if (bed_count !== undefined && parseInt(bed_count) !== ward.bed_count) {
        const currentBedsResult = await q('SELECT COUNT(*)::int as cnt FROM beds WHERE ward_id = $1', [ward.id]);
        const currentBeds = currentBedsResult[0].cnt;
        if (parseInt(bed_count) > currentBeds) {
          for (let i = currentBeds + 1; i <= parseInt(bed_count); i++) {
            await q('INSERT INTO beds (id, ward_id, bed_number, tenant_id) VALUES ($1,$2,$3,$4)', [uuidv4(), ward.id, String(i), tenantId]);
          }
        }
      }

      res.json({ success: true, message: 'Palata yangilandi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // BEDS (Koykalar)
  // ============================================================

  // GET /api/inpatient/wards/:wardId/beds — Palatadagi koykalar
  router.get('/inpatient/wards/:wardId/beds', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const wardCheck = await qGet('SELECT id FROM wards WHERE id = $1 AND tenant_id = $2', [req.params.wardId, tenantId]);
      if (!wardCheck) return res.status(404).json({ success: false, error: 'Palata topilmadi yoki huquq yo\'q' });

      const beds = await q(
        `SELECT b.*, a.patient_name, a.admission_date, a.diagnosis_initial,
                a.attending_doctor_name, a.id as admission_id
         FROM beds b
         LEFT JOIN admissions a ON a.bed_id = b.id AND a.status = 'active'
         WHERE b.ward_id = $1
         ORDER BY b.bed_number`,
        [req.params.wardId]
      );
      res.json({ success: true, data: beds });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // PATCH /api/inpatient/beds/:id — Koyka statusini o'zgartirish
  router.patch('/inpatient/beds/:id', authMiddleware, checkRole('ceo', 'admin', 'receptionist'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const bedCheck = await qGet('SELECT b.id FROM beds b JOIN wards w ON w.id = b.ward_id WHERE b.id = $1 AND w.tenant_id = $2', [req.params.id, tenantId]);
      if (!bedCheck) return res.status(404).json({ success: false, error: 'Koyka topilmadi yoki huquq yo\'q' });

      const { status } = req.body;
      if (!status || !['free', 'occupied', 'maintenance', 'cleaning'].includes(status)) {
        return res.status(400).json({ success: false, error: 'Noto\'g\'ri status' });
      }
      await q('UPDATE beds SET status = $1 WHERE id = $2', [status, req.params.id]);
      res.json({ success: true, message: 'Koyka statusi yangilandi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // ADMISSIONS (Yotqizish)
  // ============================================================

  // GET /api/inpatient/admissions — Aktiv yotqizilgan bemorlar
  router.get('/inpatient/admissions', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { status, ward_id, date } = req.query;
      let sql = `SELECT a.*, w.name as ward_name, w.floor, w.room_number, b.bed_number
                 FROM admissions a
                 LEFT JOIN wards w ON w.id = a.ward_id
                 LEFT JOIN beds b ON b.id = a.bed_id
                 WHERE a.tenant_id = $1`;
      const params = [tenantId];
      let paramIndex = 2;

      if (status) { sql += ` AND a.status = $${paramIndex++}`; params.push(status); }
      else { sql += " AND a.status = 'active'"; }
      if (ward_id) { sql += ` AND a.ward_id = $${paramIndex++}`; params.push(ward_id); }
      if (date) { sql += ` AND DATE(a.admission_date) = $${paramIndex++}`; params.push(date); }

      sql += ' ORDER BY a.admission_date DESC';

      res.json({ success: true, data: await q(sql, params) });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // GET /api/inpatient/admissions/:id — Bitta yotqizish batafsil
  router.get('/inpatient/admissions/:id', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const admission = await qGet(
        `SELECT a.*, w.name as ward_name, w.floor, w.room_number, b.bed_number,
                d.epicrisis_text, d.discharge_date, d.discharge_type, d.icd10_code,
                d.recommendations, d.follow_up_date
         FROM admissions a
         LEFT JOIN wards w ON w.id = a.ward_id
         LEFT JOIN beds b ON b.id = a.bed_id
         LEFT JOIN discharges d ON d.admission_id = a.id
         WHERE a.id = $1 AND a.tenant_id = $2`,
        [req.params.id, tenantId]
      );
      if (!admission) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      // Kunlik kuzatuvlar
      const notes = await q(
        'SELECT * FROM daily_notes WHERE admission_id = $1 ORDER BY date DESC, created_at DESC',
        [req.params.id]
      );

      // Dorilar
      const prescriptions = await q(
        'SELECT * FROM prescriptions WHERE admission_id = $1 ORDER BY created_at DESC',
        [req.params.id]
      );

      // Xizmatlar
      const services = await q(
        'SELECT * FROM inpatient_services WHERE admission_id = $1 ORDER BY date DESC',
        [req.params.id]
      );

      // Qo'shimcha bog'liq tibbiy tarix (7 ta DIGIMED shabloni) ma'lumotlari
      const [intakes, epis, clinical_diagnoses, operation_protocols, case_extracts] = await Promise.all([
        q('SELECT * FROM patient_intake_examinations WHERE admission_id = $1 ORDER BY examined_at DESC', [req.params.id]).catch(() => []),
        q('SELECT * FROM patient_epi_anamnesis WHERE admission_id = $1 ORDER BY collected_at DESC', [req.params.id]).catch(() => []),
        q('SELECT * FROM clinical_diagnoses WHERE admission_id = $1 ORDER BY created_at DESC', [req.params.id]).catch(() => []),
        q('SELECT * FROM operation_protocols WHERE admission_id = $1 ORDER BY created_at DESC', [req.params.id]).catch(() => []),
        q('SELECT * FROM medical_case_extracts WHERE admission_id = $1 ORDER BY created_at DESC', [req.params.id]).catch(() => []),
      ]);

      res.json({
        success: true,
        data: {
          ...admission,
          notes,
          prescriptions,
          services,
          intakes,
          epis,
          clinical_diagnoses,
          operation_protocols,
          case_extracts
        }
      });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // POST /api/inpatient/admissions — Yangi bemorni yotqizish
  router.post('/inpatient/admissions', authMiddleware, checkRole('ceo', 'admin', 'doctor', 'receptionist'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const {
        patient_name, patient_phone, patient_id: bodyPatientId,
        appointment_id,
        ward_id, bed_id,
        admission_type, diagnosis_initial, admission_date,
        attending_doctor_id, attending_doctor_name,
        payment_type, notes,
        // Yangi 003-forma muqova maydonlari (H bosqichi)
        height_cm, weight_kg, temperature_on_admission,
        transport_type, transport_details,
        referring_clinic, urgent_admission,
        time_since_onset, referral_diagnosis,
        diet_number, treatment_plan
      } = req.body;

      if (!patient_name) return res.status(400).json({ success: false, error: 'Bemor ismi majburiy' });

      // Bemor kartasi: berilmagan bo'lsa telefon bo'yicha upsert.
      // Statsionar tarixi ham bir kartada yig'iladi (poliklinik bilan bir joyda).
      let patientId = bodyPatientId || null;
      if (!patientId && patient_phone) {
        patientId = await upsertPatientByPhone(pool, tenantId, {
          phone: patient_phone,
          patient_name,
        });
      }

      // GUARD: yotqizishdan avval umumiy rozilik + shartnoma majburiy.
      // Bu klinika xavfsizligi (huquqiy nazorat) uchun. `skip_legal_check=true`
      // bilan chetlab o'tish mumkin — favqulodda holatlar uchun.
      // Favqulodda chetlab o'tish faqat rahbariyat/admin uchun (qabulxona o'zi o'tkaza olmaydi).
      const canSkipLegal = ['ceo', 'admin'].includes(req.user?.role) && !!req.body?.skip_legal_check;
      // Ilgari faqat ism bilan (telefonsiz) yotqizilsa, nazorat butunlay o'tkazib yuborilardi.
      if (!patientId && !canSkipLegal) {
        return res.status(400).json({
          success: false,
          error: 'Bemor telefon raqamini kiriting — yotqizish bemor kartasiga bog\'lanadi',
          code: 'PATIENT_REQUIRED',
        });
      }
      if (patientId && !canSkipLegal) {
        const hasConsent = await qGet(
          `SELECT 1 FROM patient_consents
             WHERE tenant_id = $1 AND patient_id = $2
               AND kind IN ('general_care', 'surgery_general', 'anesthesia')
             LIMIT 1`,
          [tenantId, patientId]
        );
        const hasContract = await qGet(
          `SELECT 1 FROM service_contracts
             WHERE tenant_id = $1 AND patient_id = $2
             LIMIT 1`,
          [tenantId, patientId]
        );
        if (!hasConsent || !hasContract) {
          return res.status(400).json({
            success: false,
            error: 'Yotqizish uchun avval rozilik va shartnoma imzolangan bo\'lishi kerak',
            code: 'LEGAL_DOCS_MISSING',
            details: {
              consent_signed: !!hasConsent,
              contract_signed: !!hasContract,
              patient_id: patientId,
            },
          });
        }
      }

      // Koyka bandligini tekshirish (tenant izolyatsiya bilan)
      let bedClaimed = false;
      if (bed_id) {
        const bed = await qGet(
          'SELECT b.* FROM beds b JOIN wards w ON w.id = b.ward_id WHERE b.id = $1 AND w.tenant_id = $2',
          [bed_id, tenantId]
        );
        if (!bed) return res.status(400).json({ success: false, error: 'Koyka topilmadi' });
        // Atomik band qilish: ikki qabul bir vaqtda bir koykaga tushmasin
        const claimed = await qGet(
          `UPDATE beds SET status = 'occupied' WHERE id = $1 AND status <> 'occupied' RETURNING id`,
          [bed_id]
        );
        if (!claimed) return res.status(400).json({ success: false, error: 'Koyka band' });
        bedClaimed = true;
      }

      const id = uuidv4();
      try {
      await q(
        `INSERT INTO admissions (id, tenant_id, patient_id, appointment_id, patient_name, patient_phone,
           ward_id, bed_id, admission_date, admission_type, diagnosis_initial,
           attending_doctor_id, attending_doctor_name, payment_type, notes, status,
           height_cm, weight_kg, temperature_on_admission,
           transport_type, transport_details,
           referring_clinic, urgent_admission,
           time_since_onset, referral_diagnosis,
           diet_number, treatment_plan)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
                 $17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27)`,
        [id, tenantId, patientId, appointment_id || null, patient_name, patient_phone || null,
         ward_id || null, bed_id || null,
         admission_date || new Date().toISOString(),
         admission_type || 'rejali', diagnosis_initial || null,
         attending_doctor_id || null, attending_doctor_name || null,
         payment_type || 'kassa', notes || null, 'active',
         height_cm ?? null, weight_kg ?? null, temperature_on_admission ?? null,
         transport_type || null, transport_details || null,
         referring_clinic || null, urgent_admission ? true : false,
         time_since_onset || null, referral_diagnosis || null,
         diet_number || null, treatment_plan || null]
      );
      } catch (insErr) {
        // Yozuv tushmasa koyka band bo'lib qolmasin
        if (bedClaimed) await q(`UPDATE beds SET status = 'free' WHERE id = $1`, [bed_id]).catch(() => {});
        throw insErr;
      }

      // Shifokor "yotqizish" deb yuborgan bron endi kutayotganlar ro'yxatida qolmasin
      if (appointment_id) {
        await q(
          `UPDATE appointments SET status = 'completed' WHERE id = $1 AND tenant_id = $2 AND status = 'pending_admission'`,
          [appointment_id, tenantId]
        ).catch((e) => console.warn('[ADMISSION] bronni yopib bo\'lmadi:', e.message));
      }

      res.json({ success: true, data: { id, patient_id: patientId }, message: 'Bemor yotqizildi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // PATCH /api/inpatient/admissions/:id — Ma'lumotni yangilash
  router.patch('/inpatient/admissions/:id', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const admCheck = await qGet('SELECT id FROM admissions WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
      if (!admCheck) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi yoki huquq yo\'q' });

      const {
        diagnosis_initial, diagnosis_final, attending_doctor_id, attending_doctor_name, notes,
        height_cm, weight_kg, temperature_on_admission,
        transport_type, transport_details,
        referring_clinic, urgent_admission,
        time_since_onset, referral_diagnosis,
        diet_number, treatment_plan,
      } = req.body;
      const fields = [];
      const params = [];
      let paramIndex = 1;

      if (diagnosis_initial !== undefined) { fields.push(`diagnosis_initial = $${paramIndex++}`); params.push(diagnosis_initial); }
      if (diagnosis_final !== undefined) { fields.push(`diagnosis_final = $${paramIndex++}`); params.push(diagnosis_final); }
      if (attending_doctor_id !== undefined) { fields.push(`attending_doctor_id = $${paramIndex++}`); params.push(attending_doctor_id); }
      if (attending_doctor_name !== undefined) { fields.push(`attending_doctor_name = $${paramIndex++}`); params.push(attending_doctor_name); }
      if (notes !== undefined) { fields.push(`notes = $${paramIndex++}`); params.push(notes); }
      if (height_cm !== undefined) { fields.push(`height_cm = $${paramIndex++}`); params.push(height_cm); }
      if (weight_kg !== undefined) { fields.push(`weight_kg = $${paramIndex++}`); params.push(weight_kg); }
      if (temperature_on_admission !== undefined) { fields.push(`temperature_on_admission = $${paramIndex++}`); params.push(temperature_on_admission); }
      if (transport_type !== undefined) { fields.push(`transport_type = $${paramIndex++}`); params.push(transport_type); }
      if (transport_details !== undefined) { fields.push(`transport_details = $${paramIndex++}`); params.push(transport_details); }
      if (referring_clinic !== undefined) { fields.push(`referring_clinic = $${paramIndex++}`); params.push(referring_clinic); }
      if (urgent_admission !== undefined) { fields.push(`urgent_admission = $${paramIndex++}`); params.push(!!urgent_admission); }
      if (time_since_onset !== undefined) { fields.push(`time_since_onset = $${paramIndex++}`); params.push(time_since_onset); }
      if (referral_diagnosis !== undefined) { fields.push(`referral_diagnosis = $${paramIndex++}`); params.push(referral_diagnosis); }
      if (diet_number !== undefined) { fields.push(`diet_number = $${paramIndex++}`); params.push(diet_number); }
      if (treatment_plan !== undefined) { fields.push(`treatment_plan = $${paramIndex++}`); params.push(treatment_plan); }

      if (fields.length === 0) return res.status(400).json({ success: false, error: 'O\'zgarish kiritilmadi' });

      params.push(req.params.id);
      await q(`UPDATE admissions SET ${fields.join(', ')} WHERE id = $${paramIndex}`, params);

      res.json({ success: true, message: 'Yangilandi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // POST /api/inpatient/admissions/:id/transfer — Boshqa palataga ko'chirish
  router.post('/inpatient/admissions/:id/transfer', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { ward_id, bed_id } = req.body;
      const admission = await qGet('SELECT * FROM admissions WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
      if (!admission) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      if (admission.status === 'discharged') {
        return res.status(409).json({ success: false, error: 'Chiqarilgan bemorni ko\'chirib bo\'lmaydi' });
      }

      // AVVAL yangi koykani tekshirib band qilamiz, KEYIN eskisini bo'shatamiz.
      // Ilgari eski koyka darrov bo'shatilardi — yangisi topilmasa yoki band bo'lsa
      // bemor koykasiz qolardi, band koykaga esa ikkinchi bemor tushib ketardi.
      if (bed_id && bed_id !== admission.bed_id) {
        const bedCheck = await qGet('SELECT b.id FROM beds b JOIN wards w ON w.id = b.ward_id WHERE b.id = $1 AND w.tenant_id = $2', [bed_id, tenantId]);
        if (!bedCheck) return res.status(400).json({ success: false, error: 'Yangi koyka topilmadi' });
        const claimed = await qGet(`UPDATE beds SET status = 'occupied' WHERE id = $1 AND status <> 'occupied' RETURNING id`, [bed_id]);
        if (!claimed) return res.status(400).json({ success: false, error: 'Yangi koyka band' });
      }
      if (admission.bed_id && admission.bed_id !== bed_id) {
        await q('UPDATE beds SET status = $1 WHERE id = $2', ['free', admission.bed_id]);
      }

      await q('UPDATE admissions SET ward_id = $1, bed_id = $2 WHERE id = $3',
        [ward_id || null, bed_id || null, req.params.id]);

      res.json({ success: true, message: 'Ko\'chirildi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // DAILY NOTES (Kunlik kuzatuv)
  // ============================================================

  // POST /api/inpatient/daily-notes — Kunlik kuzatuv (obhod) qo'shish
  router.post('/inpatient/daily-notes', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const {
        admission_id, date, shift,
        temperature, blood_pressure, pulse, respiration, saturation,
        complaints, objective_status, treatment_plan, notes,
        raw_text, ai_summary, data_json,
      } = req.body;

      if (!admission_id) return res.status(400).json({ success: false, error: 'Admission ID majburiy' });
      const adm = await qGet(
        'SELECT id, patient_id, status FROM admissions WHERE id = $1 AND tenant_id = $2',
        [admission_id, tenantId]
      );
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });
      if (adm.status === 'discharged') {
        return res.status(409).json({ success: false, error: 'Bemor chiqarilgan — yangi kuzatuv yozib bo\'lmaydi' });
      }
      const vit = validateManualVitals(req.body);
      if (vit.error) return res.status(400).json({ success: false, error: vit.error });

      const id = uuidv4();
      await q(
        `INSERT INTO daily_notes (id, tenant_id, admission_id, patient_id, doctor_id, doctor_name,
           nurse_id, nurse_name, date, shift,
           temperature, blood_pressure, pulse, respiration, saturation,
           complaints, objective_status, treatment_plan, notes,
           raw_text, ai_summary, data_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [id, tenantId, admission_id, adm.patient_id,
         req.user?.id || null, req.user?.name || null,
         null, null,
         date || new Date().toISOString().split('T')[0],
         shift || shiftNow(),
         vit.values.temperature, vit.values.blood_pressure,
         vit.values.pulse, vit.values.respiration, vit.values.saturation,
         complaints || null, objective_status || null,
         treatment_plan || null, notes || null,
         raw_text || null, ai_summary || null,
         data_json ? JSON.stringify(data_json) : null]
      );

      // AUTO-AGENT: vital-anomaly — kritik chegaralarni tekshirib alertga yozadi.
      // Fire-and-forget: response'ni ushlab turmaymiz.
      try {
        const va = vitalAnomaly.handler({
          temperature: vit.values.temperature,
          blood_pressure: vit.values.blood_pressure,
          pulse: vit.values.pulse,
          respiration: vit.values.respiration,
          saturation: vit.values.saturation,
        });
        if (va?.alerts?.length) {
          saveAlerts(pool, {
            tenantId, patientId: adm.patient_id, admissionId: admission_id,
            sourceKind: 'daily_note', sourceId: id, agentName: 'vital-anomaly',
          }, va.alerts).catch(() => {});
        }
      } catch (aiErr) {
        console.warn('[SAFETY vital-anomaly]', aiErr.message);
      }

      res.json({ success: true, data: { id }, message: 'Kuzatuv qo\'shildi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // PUT /api/inpatient/daily-notes/:id — ovozli obhodni shifokor tuzatishi.
  // Ilgari tuzatish YANGI yozuv qo'shardi, AI ning tekshirilmagan yozuvi esa kartada qolib ketardi.
  // Faqat yozgan shifokorning o'zi va faqat shu kuni. Asl diktant (raw_text) va AI ajratgani
  // (data_json) o'zgarmaydi — nima aytilgani va nima tuzatilgani keyin ham ko'rinadi.
  router.put('/inpatient/daily-notes/:id', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const note = await qGet(
        `SELECT n.id, n.doctor_id, n.patient_id, n.admission_id, a.status, (n.date = CURRENT_DATE) AS is_today
           FROM daily_notes n JOIN admissions a ON a.id = n.admission_id AND a.tenant_id = n.tenant_id
          WHERE n.id = $1 AND n.tenant_id = $2`,
        [req.params.id, tenantId]
      );
      if (!note) return res.status(404).json({ success: false, error: 'Kuzatuv topilmadi' });
      if (!note.doctor_id || String(note.doctor_id) !== String(req.user?.id)) {
        return res.status(403).json({ success: false, error: 'Kuzatuvni faqat uni yozgan shifokor tuzata oladi' });
      }
      if (note.status === 'discharged' || !note.is_today) {
        return res.status(409).json({ success: false, error: "Eski kuzatuvni o'zgartirib bo'lmaydi — yangi yozuv qo'shing" });
      }
      const b = req.body || {};
      const vit = validateManualVitals(b);
      if (vit.error) return res.status(400).json({ success: false, error: vit.error });

      // Faqat yuborilgan maydonlar yangilanadi: ekranda ko'rinmagan qiymat jimgina o'chib ketmasin
      const sets = [];
      const params = [];
      const setCol = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
      for (const k of ['temperature', 'blood_pressure', 'pulse', 'respiration', 'saturation']) {
        if (b[k] !== undefined) setCol(k, vit.values[k]);
      }
      for (const k of ['complaints', 'objective_status', 'treatment_plan', 'notes', 'ai_summary']) {
        if (b[k] !== undefined) setCol(k, b[k] || null);
      }
      if (!sets.length) return res.status(400).json({ success: false, error: "O'zgartirish yuborilmadi" });
      params.push(note.id, tenantId);
      await q(
        `UPDATE daily_notes SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND tenant_id = $${params.length}`,
        params
      );

      // Tuzatilgan ko'rsatkich ham xavfsizlik tekshiruvidan o'tadi
      const va = vitalAnomaly.handler(vit.values);
      if (va?.alerts?.length) {
        saveAlerts(pool, {
          tenantId, patientId: note.patient_id, admissionId: note.admission_id,
          sourceKind: 'daily_note', sourceId: note.id, agentName: 'vital-anomaly',
        }, va.alerts).catch(() => {});
      }
      res.json({ success: true, data: { id: note.id }, message: 'Kuzatuv tuzatildi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // PRESCRIPTIONS (Dori tayinlov)
  // ============================================================

  // POST /api/inpatient/prescriptions — Dori tayinlash
  router.post('/inpatient/prescriptions', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { admission_id, medicine_name, dosage, route, frequency, start_date, end_date } = req.body;
      if (!admission_id || !medicine_name) {
        return res.status(400).json({ success: false, error: 'Admission ID va dori nomi majburiy' });
      }
      const admFull = await qGet('SELECT id, patient_id, status FROM admissions WHERE id = $1 AND tenant_id = $2', [admission_id, tenantId]);
      if (!admFull) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });
      if (admFull.status === 'discharged') {
        return res.status(409).json({ success: false, error: 'Bemor chiqarilgan — yangi dori tayinlab bo\'lmaydi' });
      }

      const id = uuidv4();
      await q(
        `INSERT INTO prescriptions (id, tenant_id, admission_id, doctor_id, doctor_name,
           medicine_name, dosage, route, frequency, start_date, end_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, tenantId, admission_id, req.user?.id || null, req.user?.name || null,
         medicine_name, dosage || null, route || 'ichish', frequency || null,
         start_date || null, end_date || null]
      );

      // AUTO-AGENT: drug-interaction — allergiya + faol dorilar bilan tekshiruv
      try {
        const [allergies, activeMeds] = await Promise.all([
          fetchAllergies(pool, tenantId, admFull.patient_id),
          fetchActiveMeds(pool, tenantId, admFull.patient_id),
        ]);
        const di = await drugInteraction.handler({
          new_drug: `${medicine_name}${dosage ? ' ' + dosage : ''}`,
          allergies,
          active_meds: activeMeds.filter((m) => !m.toLowerCase().includes(String(medicine_name).toLowerCase())),
        });
        if (di?.alerts?.length) {
          saveAlerts(pool, {
            tenantId, patientId: admFull.patient_id, admissionId: admission_id,
            sourceKind: 'prescription', sourceId: id, agentName: 'drug-interaction',
          }, di.alerts).catch(() => {});
        }
      } catch (aiErr) {
        console.warn('[SAFETY drug-interaction]', aiErr.message);
      }

      res.json({ success: true, data: { id }, message: 'Dori tayinlandi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // PATCH /api/inpatient/prescriptions/:id — Dori statusini o'zgartirish
  router.patch('/inpatient/prescriptions/:id', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const preCheck = await qGet('SELECT p.id FROM prescriptions p JOIN admissions a ON a.id = p.admission_id WHERE p.id = $1 AND a.tenant_id = $2', [req.params.id, tenantId]);
      if (!preCheck) return res.status(404).json({ success: false, error: 'Tayinlov topilmadi' });

      const { status } = req.body;
      if (!status || !['active', 'completed', 'cancelled'].includes(status)) {
        return res.status(400).json({ success: false, error: 'Noto\'g\'ri status' });
      }
      await q('UPDATE prescriptions SET status = $1 WHERE id = $2', [status, req.params.id]);
      res.json({ success: true, message: 'Dori statusi yangilandi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // INPATIENT SERVICES (Statsionar xizmatlar)
  // ============================================================

  // POST /api/inpatient/services — Xizmat qo'shish
  router.post('/inpatient/services', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { admission_id, service_name, quantity, price, performed_by, performed_by_name, date } = req.body;
      if (!admission_id || !service_name || !price) {
        return res.status(400).json({ success: false, error: 'Admission ID, xizmat nomi va narx majburiy' });
      }
      const admCheck = await qGet('SELECT id FROM admissions WHERE id = $1 AND tenant_id = $2', [admission_id, tenantId]);
      if (!admCheck) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const qty = parseFloat(quantity) || 1;
      const total = qty * parseFloat(price);

      const id = uuidv4();
      await q(
        `INSERT INTO inpatient_services (id, tenant_id, admission_id, service_name, quantity, price, total, performed_by, performed_by_name, date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, tenantId, admission_id, service_name, qty, parseFloat(price), total,
         performed_by || null, performed_by_name || null,
         date || new Date().toISOString().split('T')[0]]
      );

      res.json({ success: true, data: { id, total }, message: 'Xizmat qo\'shildi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // DISCHARGE (Chiqarish)
  // ============================================================

  // POST /api/inpatient/discharge — Bemorni chiqarish
  router.post('/inpatient/discharge', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { admission_id, discharge_date, discharge_type, diagnosis_final, icd10_code, recommendations, follow_up_date, epicrisis_text } = req.body;
      if (!admission_id) return res.status(400).json({ success: false, error: 'Admission ID majburiy' });

      const admission = await qGet('SELECT * FROM admissions WHERE id = $1 AND tenant_id = $2', [admission_id, tenantId]);
      if (!admission) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });
      if (admission.status === 'discharged') return res.status(400).json({ success: false, error: 'Bemor allaqachon chiqarilgan' });

      const id = uuidv4();
      await q(
        `INSERT INTO discharges (id, tenant_id, admission_id, discharge_date, discharge_type,
           diagnosis_final, icd10_code, recommendations, follow_up_date, epicrisis_text)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, tenantId, admission_id,
         discharge_date || new Date().toISOString().split('T')[0],
         discharge_type || 'tuzalgan',
         diagnosis_final || admission.diagnosis_initial,
         icd10_code || null, recommendations || null,
         follow_up_date || null, epicrisis_text || null]
      );

      // Admission statusni 'discharged' ga o'zgartirish
      await q('UPDATE admissions SET status = $1, discharge_date = $2, diagnosis_final = $3 WHERE id = $4',
        ['discharged',
         discharge_date || new Date().toISOString().split('T')[0],
         diagnosis_final || null,
         admission_id]);

      // Koykani bo'shatish
      if (admission.bed_id) {
        await q('UPDATE beds SET status = $1 WHERE id = $2', ['free', admission.bed_id]);
      }

      res.json({ success: true, data: { id }, message: 'Bemor chiqarildi' });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // DASHBOARD STATS (Statistika)
  // ============================================================

  // GET /api/inpatient/stats — Statsionar statistikasi
  router.get('/inpatient/stats', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { period } = req.query; // today, week, month

      // Asosiy ko'rsatkichlar
      const totalBedsRow = await qGet(
        'SELECT COUNT(*)::int as cnt FROM beds b JOIN wards w ON w.id = b.ward_id WHERE w.tenant_id = $1',
        [tenantId]
      );
      const totalBeds = totalBedsRow ? totalBedsRow.cnt : 0;

      const freeBedsRow = await qGet(
        "SELECT COUNT(*)::int as cnt FROM beds b JOIN wards w ON w.id = b.ward_id WHERE w.tenant_id = $1 AND b.status = 'free'",
        [tenantId]
      );
      const freeBeds = freeBedsRow ? freeBedsRow.cnt : 0;

      const occupiedBedsRow = await qGet(
        "SELECT COUNT(*)::int as cnt FROM beds b JOIN wards w ON w.id = b.ward_id WHERE w.tenant_id = $1 AND b.status = 'occupied'",
        [tenantId]
      );
      const occupiedBeds = occupiedBedsRow ? occupiedBedsRow.cnt : 0;

      const activeAdmissionsRow = await qGet(
        "SELECT COUNT(*)::int as cnt FROM admissions WHERE tenant_id = $1 AND status = 'active'",
        [tenantId]
      );
      const activeAdmissions = activeAdmissionsRow ? activeAdmissionsRow.cnt : 0;

      // Bugungi qabul
      const today = new Date().toISOString().split('T')[0];
      const todayAdmissionsRow = await qGet(
        "SELECT COUNT(*)::int as cnt FROM admissions WHERE tenant_id = $1 AND DATE(admission_date) = $2",
        [tenantId, today]
      );
      const todayAdmissions = todayAdmissionsRow ? todayAdmissionsRow.cnt : 0;

      const todayDischargesRow = await qGet(
        "SELECT COUNT(*)::int as cnt FROM discharges WHERE DATE(discharge_date) = $1",
        [today]
      );
      const todayDischarges = todayDischargesRow ? todayDischargesRow.cnt : 0;

      // Palatalar bo'ylab bandlik
      const wardsStats = await q(
        `SELECT w.id, w.name, w.floor, w.room_number,
                COUNT(b.id)::int as total_beds,
                SUM(CASE WHEN b.status = 'free' THEN 1 ELSE 0 END)::int as free_beds,
                SUM(CASE WHEN b.status = 'occupied' THEN 1 ELSE 0 END)::int as occupied_beds
         FROM wards w
         LEFT JOIN beds b ON b.ward_id = w.id
         WHERE w.tenant_id = $1
         GROUP BY w.id
         ORDER BY w.name`,
        [tenantId]
      );

      const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

      res.json({
        success: true,
        data: {
          total_beds: totalBeds,
          free_beds: freeBeds,
          occupied_beds: occupiedBeds,
          occupancy_rate: occupancyRate,
          active_admissions: activeAdmissions,
          today_admissions: todayAdmissions,
          today_discharges: todayDischarges,
          wards: wardsStats
        }
      });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // GET /api/inpatient/patients — Barcha bemorlar ro'yxati (search)
  router.get('/inpatient/patients', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const { q: query } = req.query;

      let sql = `SELECT DISTINCT a.patient_id, a.patient_name, a.patient_phone,
                        MAX(a.admission_date) as last_admission,
                        COUNT(*) as total_admissions
                 FROM admissions a
                 WHERE a.tenant_id = $1`;
      const params = [tenantId];

      if (query) {
        sql += ' AND (a.patient_name LIKE $2 OR a.patient_phone LIKE $3)';
        params.push(`%${query}%`, `%${query}%`);
      }

      sql += ' GROUP BY a.patient_name ORDER BY last_admission DESC LIMIT 50';

      res.json({ success: true, data: await q(sql, params) });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // YANGI: PALATA XARITASI (koyka-koyka)
  // ============================================================

  // GET /api/inpatient/wards/board — Barcha palatalar + koykalar + kimda kim yotgan
  // Nima uchun bir endpoint: hamshira/doctor bir qarashda hammasini ko'rsin,
  // N+1 so'rovsiz. Kichik klinikada wards ~20, beds ~200 — bitta so'rov yetadi.
  router.get('/inpatient/wards/board', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const wards = await q(
        `SELECT id, name, floor, room_number, department, status
         FROM wards WHERE tenant_id = $1 ORDER BY floor NULLS LAST, name`,
        [tenantId]
      );
      const beds = await q(
        `SELECT b.id, b.ward_id, b.bed_number, b.bed_type, b.status,
                a.id AS admission_id, a.patient_id, a.patient_name,
                a.admission_date, a.diagnosis_initial, a.attending_doctor_name,
                p.medical_record_number, p.phone
         FROM beds b
         JOIN wards w ON w.id = b.ward_id
         LEFT JOIN admissions a ON a.bed_id = b.id AND a.status = 'active' AND a.tenant_id = w.tenant_id
         LEFT JOIN patients p ON p.id = a.patient_id AND p.tenant_id = w.tenant_id
         WHERE w.tenant_id = $1
         ORDER BY w.name, b.bed_number`,
        [tenantId]
      );
      // Palatalarga koykalarni guruhlash
      const byWard = new Map(wards.map((w) => [w.id, { ...w, beds: [] }]));
      for (const bed of beds) {
        const bucket = byWard.get(bed.ward_id);
        if (bucket) bucket.beds.push(bed);
      }
      res.json({ success: true, wards: [...byWard.values()] });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // BOSQICH G: 003-FORMA A4 CHOP ETISH
  // ============================================================
  // GET /inpatient/admissions/:id/print/003 — barcha bo'limlar birlashtirilgan PDF
  router.get('/inpatient/admissions/:id/print/003', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const admId = req.params.id;

      const admission = await qGet(
        `SELECT a.*, w.name AS ward_name, b.bed_number
         FROM admissions a
         LEFT JOIN wards w ON w.id = a.ward_id AND w.tenant_id = a.tenant_id
         LEFT JOIN beds b ON b.id = a.bed_id
         WHERE a.id = $1 AND a.tenant_id = $2`,
        [admId, tenantId]
      );
      if (!admission) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const tenant = await qGet(
        `SELECT id, name, legal_name, inn, mfo, bank_account, bank_name,
                legal_address, director_name, director_position
         FROM tenants WHERE id = $1`,
        [tenantId]
      );
      const patient = admission.patient_id ? await qGet(
        `SELECT * FROM patients WHERE id = $1 AND tenant_id = $2`,
        [admission.patient_id, tenantId]
      ) : { first_name: admission.patient_name || 'Noma\'lum', phone: admission.patient_phone };

      // Barcha bog'liq ma'lumotlarni parallel yig'amiz
      const [intakes, epis, clinicalDiagnoses, operationProtocols, caseExtracts, dailyNotes, prescriptions, executions, labs, services, consents, contracts, acts, dischargeArr] =
        await Promise.all([
          q(`SELECT * FROM patient_intake_examinations WHERE tenant_id = $1 AND admission_id = $2 ORDER BY examined_at`, [tenantId, admId]).catch(() => []),
          q(`SELECT * FROM patient_epi_anamnesis WHERE tenant_id = $1 AND admission_id = $2 ORDER BY collected_at`, [tenantId, admId]).catch(() => []),
          q(`SELECT * FROM clinical_diagnoses WHERE tenant_id = $1 AND admission_id = $2 ORDER BY created_at`, [tenantId, admId]).catch(() => []),
          q(`SELECT * FROM operation_protocols WHERE tenant_id = $1 AND admission_id = $2 ORDER BY start_time, created_at`, [tenantId, admId]).catch(() => []),
          q(`SELECT * FROM medical_case_extracts WHERE tenant_id = $1 AND admission_id = $2 ORDER BY created_at`, [tenantId, admId]).catch(() => []),
          q(`SELECT * FROM daily_notes WHERE tenant_id = $1 AND admission_id = $2 ORDER BY date, created_at`, [tenantId, admId]),
          q(`SELECT * FROM prescriptions WHERE tenant_id = $1 AND admission_id = $2 ORDER BY created_at`, [tenantId, admId]),
          q(`SELECT * FROM prescription_executions WHERE tenant_id = $1 AND admission_id = $2 ORDER BY executed_at`, [tenantId, admId]),
          q(`SELECT lo.*, lr.conclusion AS result_conclusion, lr.values_json AS result_values
             FROM lab_orders lo LEFT JOIN lab_results lr ON lr.lab_order_id = lo.id AND lr.tenant_id = lo.tenant_id
             WHERE lo.tenant_id = $1 AND lo.admission_id = $2 ORDER BY lo.ordered_at`, [tenantId, admId]),
          q(`SELECT * FROM inpatient_services WHERE tenant_id = $1 AND admission_id = $2 ORDER BY date`, [tenantId, admId]),
          q(`SELECT * FROM patient_consents WHERE tenant_id = $1 AND admission_id = $2 ORDER BY signed_at`, [tenantId, admId]),
          q(`SELECT * FROM service_contracts WHERE tenant_id = $1 AND admission_id = $2 ORDER BY contract_date`, [tenantId, admId]),
          q(`SELECT * FROM service_acts WHERE tenant_id = $1 AND admission_id = $2 ORDER BY act_date`, [tenantId, admId]),
          q(`SELECT * FROM discharges WHERE tenant_id = $1 AND admission_id = $2 LIMIT 1`, [tenantId, admId]),
        ]);

      const pdf = await generateForm003Pdf({
        tenant, patient, admission,
        intakes, epis,
        clinical_diagnoses: clinicalDiagnoses,
        operation_protocols: operationProtocols,
        case_extracts: caseExtracts,
        daily_notes: dailyNotes,
        prescriptions, executions, labs, services,
        consents, contracts, acts,
        discharge: dischargeArr[0] || null,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition',
        `inline; filename="003-forma-${patient.medical_record_number || admId}.pdf"`);
      res.send(pdf);
    } catch (e) {
      console.error('[FORM003]', e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // BOSQICH E: RETSEPT BAJARISH JURNALI
  // ============================================================
  // POST /prescriptions/:id/execute — hamshira dorini bajarganini yozib qo'yadi.
  router.post('/inpatient/prescriptions/:id/execute',
    authMiddleware, checkRole('ceo', 'admin', 'doctor', 'receptionist', 'nurse'),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const pres = await qGet(
          `SELECT p.id, p.admission_id, a.patient_id FROM prescriptions p
           JOIN admissions a ON a.id = p.admission_id
           WHERE p.id = $1 AND p.tenant_id = $2`,
          [req.params.id, tenantId]
        );
        if (!pres) return res.status(404).json({ success: false, error: 'Retsept topilmadi' });
        const { shift, notes } = req.body || {};
        const id = uuidv4();
        await q(
          `INSERT INTO prescription_executions
             (id, tenant_id, prescription_id, admission_id, patient_id,
              nurse_id, nurse_name, shift, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [id, tenantId, pres.id, pres.admission_id, pres.patient_id,
           req.user?.id || null, req.user?.name || req.user?.username || null,
           shift || null, notes || null]
        );
        res.json({ success: true, id });
      } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    }
  );

  // GET /admissions/:id/med-schedule — bugungi dorilar va bajarilishlar
  router.get('/inpatient/admissions/:id/med-schedule', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const admId = req.params.id;
      const adm = await qGet(
        'SELECT id, diet_number FROM admissions WHERE id = $1 AND tenant_id = $2',
        [admId, tenantId]
      );
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const meds = await q(
        `SELECT p.id, p.medicine_name, p.dosage, p.route, p.frequency,
                p.start_date, p.end_date, p.status, p.doctor_name,
                COALESCE(json_agg(
                  json_build_object(
                    'id', pe.id, 'at', pe.executed_at,
                    'nurse', pe.nurse_name, 'shift', pe.shift, 'notes', pe.notes
                  ) ORDER BY pe.executed_at
                ) FILTER (WHERE pe.id IS NOT NULL), '[]') AS executions
         FROM prescriptions p
         LEFT JOIN prescription_executions pe
           ON pe.prescription_id = p.id AND pe.tenant_id = p.tenant_id
           AND DATE(pe.executed_at) = CURRENT_DATE
         WHERE p.admission_id = $1 AND p.tenant_id = $2 AND p.status = 'active'
         GROUP BY p.id
         ORDER BY p.created_at`,
        [admId, tenantId]
      );

      res.json({ success: true, admission_id: admId, diet_number: adm.diet_number, medicines: meds });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // PATCH /admissions/:id/diet — parhez stoli raqami
  router.patch('/inpatient/admissions/:id/diet',
    authMiddleware, checkRole('ceo', 'admin', 'doctor'),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const n = parseInt(req.body?.diet_number, 10);
        if (!Number.isFinite(n) || n < 0 || n > 20) {
          return res.status(400).json({ success: false, error: 'diet_number 0-20' });
        }
        const r = await pool.query(
          'UPDATE admissions SET diet_number = $1 WHERE id = $2 AND tenant_id = $3',
          [n, req.params.id, tenantId]
        );
        if (r.rowCount === 0) return res.status(404).json({ success: false, error: 'Topilmadi' });
        res.json({ success: true });
      } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    }
  );

  // ============================================================
  // BOSQICH C: XARORAT VARAQASI (grafik uchun vaqt qatorlari)
  // ============================================================
  // GET /api/inpatient/admissions/:id/vitals — bir admission bo'yicha
  // barcha daily_notes qiymatlari (t°, A/D, puls, nafas, saturation)
  // — front-end Recharts bilan grafik chizadi.
  router.get('/inpatient/admissions/:id/vitals', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const admissionId = req.params.id;
      const adm = await qGet(
        `SELECT id, admission_date, discharge_date, patient_id, patient_name
         FROM admissions WHERE id = $1 AND tenant_id = $2`,
        [admissionId, tenantId]
      );
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const notes = await q(
        `SELECT id, date, shift, created_at,
                temperature, blood_pressure, pulse, respiration, saturation
         FROM daily_notes
         WHERE tenant_id = $1 AND admission_id = $2
         ORDER BY date ASC, created_at ASC`,
        [tenantId, admissionId]
      );

      // A/D "120/80" formatidan sistolik va diastolik ajratish
      const parseBP = (s) => {
        if (!s) return { sys: null, dia: null };
        const m = String(s).match(/^\s*(\d{2,3})\s*\/\s*(\d{2,3})/);
        return m ? { sys: parseInt(m[1], 10), dia: parseInt(m[2], 10) } : { sys: null, dia: null };
      };

      const points = notes.map((n) => {
        const bp = parseBP(n.blood_pressure);
        return {
          id: n.id,
          date: n.date,
          shift: n.shift,
          at: n.created_at,
          temperature: n.temperature != null ? Number(n.temperature) : null,
          bp_sys: bp.sys, bp_dia: bp.dia, blood_pressure: n.blood_pressure,
          pulse: n.pulse, respiration: n.respiration, saturation: n.saturation,
        };
      });

      res.json({
        success: true,
        admission: {
          id: adm.id, patient_id: adm.patient_id, patient_name: adm.patient_name,
          admission_date: adm.admission_date, discharge_date: adm.discharge_date,
        },
        points,
      });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // ============================================================
  // YANGI: OVOZLI OBHOD
  // ============================================================

  // POST /api/inpatient/daily-notes/voice — Ovoz -> STT -> LLM -> daily_notes
  //
  // Shifokor obhod paytida gapiradi: "Bemor holati o'rtacha, temp 37.2,
  // bosim 130/80, shikoyati bosh og'rig'i, davom qilinsin".
  // LLM: temperature, blood_pressure, pulse, complaints, treatment_plan
  // maydonlariga ajratadi + qisqa ai_summary yozadi.
  //
  // Xato bo'lsa saqlanmaydi — shifokor qo'lda kiritish oynasiga tushadi.
  // ── OVOZLI YOTQIZISH (003-forma) ──
  // Shifokor bemor yonida gapiradi: "Shoshilinch yotqizamiz, kirish tashxisi
  // o'tkir appenditsit, uch kundan beri og'riq, tez yordam olib keldi,
  // harorat 37.8, bo'yi 172, vazni 68, parhez 1-stol".
  //
  // YOTQIZISHNI YARATMAYDI — faqat formani to'ldirish uchun maydonlarni
  // qaytaradi. Yotqizish huquqiy oqibatga ega (rozilik + shartnoma
  // tekshiruvi bor) va uni shifokor formani ko'rib, tasdiqlab yaratadi.
  router.post('/inpatient/admissions/voice',
    authMiddleware, checkRole('ceo', 'admin', 'doctor', 'receptionist'),
    upload ? upload.single('audio') : (req, _res, next) => next(),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const { language, patient_name } = req.body || {};
        if (!req.file) return res.status(400).json({ success: false, error: 'Audio fayl majburiy' });

        const { transcribe, executeAgent } = await import('../../ai/orchestrator.js');
        const { saveRecording, markTranscribed, markFailed } =
          await import('../services/voice-store.js');

        // Yotqizish hali yaratilmagan — refId yo'q, patientId ham hali
        // noma'lum bo'lishi mumkin. Yozuv baribir saqlanadi: keyin
        // kerak bo'lsa vaqt bo'yicha topiladi.
        const rec = await saveRecording(pool, {
          tenantId, userId: req.user?.id, source: 'admission',
          refId: null, patientId: null,
          buffer: req.file.buffer, mime: req.file.mimetype,
          originalName: req.file.originalname, language,
        });

        const stt = await transcribe(req.file.buffer, req.file.originalname || 'audio.webm', { language });
        if (stt.error) {
          await markFailed(pool, rec?.id, stt.error);
          return res.status(stt.code === 'UNSUPPORTED_LANGUAGE' ? 400 : 502)
            .json({ success: false, error: stt.error, code: stt.code, recording_saved: !!rec });
        }
        const text = stt.text || '';

        // Bo'sh matn hech qachon o'tmaydi — aks holda LLM bo'sh matndan
        // tashxis "o'ylab topadi" va u kasallik tarixiga tushadi.
        if (!text.trim()) {
          await markFailed(pool, rec?.id, 'EMPTY_TRANSCRIPT');
          return res.status(422).json({
            success: false, code: 'EMPTY_TRANSCRIPT',
            error: 'Ovoz aniqlanmadi. Mikrofonni tekshirib, qaytadan aytib bering.',
            recording_saved: !!rec,
          });
        }
        await markTranscribed(pool, rec?.id, text);

        const run = await executeAgent('admission-scribe',
          { text, patient_name: patient_name || null },
          { tenantId, user: req.user });

        // Agent yiqilsa ham diktant yo'qolmaydi — shifokor xom matnni ko'radi
        if (!run.success) {
          return res.json({
            success: true, transcription: text, fields: {}, structured: false,
            recording_saved: !!rec,
            note: `AI matnni ajrata olmadi (${run.error}). Diktant saqlangan, formani qo'lda to'ldiring.`,
          });
        }

        res.json({
          success: true,
          transcription: text,
          language: stt.language || null,
          fields: run.data.fields,
          structured: run.data.structured,
          recording_saved: !!rec,
          note: run.data.note || null,
        });
      } catch (e) {
        console.error('[INPATIENT admission voice]', e);
        res.status(500).json({ success: false, error: e.message });
      }
    }
  );

  router.post('/inpatient/daily-notes/voice',
    authMiddleware, checkRole('ceo', 'admin', 'doctor'),
    upload ? upload.single('audio') : (req, _res, next) => next(),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const { admission_id, language } = req.body;
        if (!admission_id) return res.status(400).json({ success: false, error: 'admission_id majburiy' });
        if (!req.file) return res.status(400).json({ success: false, error: 'Audio fayl majburiy' });

        const adm = await qGet(
          'SELECT id, patient_id, status FROM admissions WHERE id = $1 AND tenant_id = $2',
          [admission_id, tenantId]
        );
        if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });
        if (adm.status === 'discharged') {
          return res.status(409).json({ success: false, error: 'Bemor chiqarilgan — yangi kuzatuv yozib bo\'lmaydi' });
        }

        const { transcribe, executeAgent } = await import('../../ai/orchestrator.js');
        const { saveRecording, markTranscribed, markFailed } =
          await import('../services/voice-store.js');

        // AVVAL DISKKA YOZAMIZ. Obhod kun davomida bir marta bo'ladi va
        // shifokor bir necha bemorni ketma-ket aytadi — xato bo'lsa
        // qaysi bemor haqida nima aytganini eslash deyarli imkonsiz.
        const rec = await saveRecording(pool, {
          tenantId, userId: req.user?.id, source: 'obhod',
          refId: admission_id, patientId: adm.patient_id,
          buffer: req.file.buffer, mime: req.file.mimetype,
          originalName: req.file.originalname, language,
        });

        const stt = await transcribe(req.file.buffer, req.file.originalname || 'audio.webm', { language });
        if (stt.error) {
          await markFailed(pool, rec?.id, stt.error);
          return res.status(stt.code === 'UNSUPPORTED_LANGUAGE' ? 400 : 500)
            .json({ success: false, error: stt.error, code: stt.code, recording_saved: !!rec });
        }
        const text = stt.text || '';

        // BO'SH MATNDA TO'XTAYMIZ.
        // Bu yerda xato ayniqsa qimmatga tushadi: bo'sh matndan LLM
        // ko'rsatkichlarni "o'ylab topadi", ular daily_notes ga yoziladi
        // VA vitalAnomaly xavfsizlik agentiga uzatiladi — ya'ni ogohlantirish
        // tizimi mavjud bo'lmagan o'lchovlar ustida ishlaydi.
        if (!text.trim()) {
          await markFailed(pool, rec?.id, 'EMPTY_TRANSCRIPT');
          return res.status(422).json({
            success: false,
            code: 'EMPTY_TRANSCRIPT',
            error: 'Ovoz aniqlanmadi. Mikrofonni tekshirib, obhodni qaytadan aytib bering.',
            recording_saved: !!rec,
          });
        }
        // Matn qo'lga kirdi — endi u bazada, keyingi qadam yiqilsa ham yo'qolmaydi
        await markTranscribed(pool, rec?.id, text);

        // ORKESTRATOR ORQALI. Ilgari bu yerda `llm()` to'g'ridan-to'g'ri
        // chaqirilar va prompt `obhod-scribe` agentidagi promptning
        // NUSXASI edi — ya'ni agent ro'yxatda turardi, lekin hech qachon
        // ishlatilmasdi va ikkita nusxa vaqt o'tishi bilan ajralib ketardi.
        // Agent orqali o'tish qo'shimcha himoya ham beradi: kirish
        // validatsiyasi (zod), timeout va ishlatilishni hisobga olish.
        const run = await executeAgent('obhod-scribe', { text, language },
          { tenantId, user: req.user });

        // AI ajrata olmasa ham obhod YOZILADI — xom matn bilan. Ilgari
        // `llm()` xato obyekt yoki matn qaytarsa, `parsed.temperature`
        // undefined bo'lib, hamma maydon jimgina NULL bilan yozilardi va
        // shifokor buni sezmasdi.
        const extractedRaw = run.success ? run.data?.extracted : null;
        const parsed = (extractedRaw && typeof extractedRaw === 'object') ? extractedRaw : {};
        const aiFailed = !run.success || !extractedRaw || typeof extractedRaw !== 'object';
        if (aiFailed) {
          console.warn('[OBHOD] AI ajrata olmadi:', run.error || 'JSON emas');
        }

        // Bazaga yozamiz
        const id = uuidv4();
        // STT/LLM fetch()'laridan keyin tenant DB konteksti yo'qolishi mumkin — yozuv RLS ga urilmasin.
        await runWithTenantDbContext(tenantId, () => q(
          `INSERT INTO daily_notes (id, tenant_id, admission_id, patient_id,
             doctor_id, doctor_name, date, shift,
             temperature, blood_pressure, pulse, respiration, saturation,
             complaints, objective_status, treatment_plan,
             raw_text, ai_summary, data_json)
           VALUES ($1,$2,$3,$4,$5,$6,CURRENT_DATE,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [id, tenantId, admission_id, adm.patient_id,
           req.user?.id || null, req.user?.name || req.user?.username || null,
           shiftNow(),
           parsed.temperature ?? null, parsed.blood_pressure || null,
           parsed.pulse ?? null, parsed.respiration ?? null, parsed.saturation ?? null,
           parsed.complaints || null, parsed.objective_status || null, parsed.treatment_plan || null,
           text, parsed.ai_summary || null, JSON.stringify(parsed)]
        ));

        // AI hisobi bu yerda YOZILMAYDI: obhod diktanti orkestrator orqali
        // o'tadi (executeAgent -> obhod-scribe) va runtime uni O'ZI hisobga
        // oladi (ai/core/runtime.js: meterUsage). Bu yerda qo'lda yozilsa
        // bitta diktant IKKI marta hisoblanardi va klinikaning AI kvotasi
        // ikki barobar tez tugardi.

        // AUTO-AGENT: vital-anomaly ovozli obhod maydonlaridan.
        // AI ajrata olmagan bo'lsa ISHGA TUSHIRMAYMIZ: barcha ko'rsatkich
        // NULL bo'ladi va xavfsizlik agenti mavjud bo'lmagan o'lchovlar
        // ustida ishlaydi — bu eng yaxshi holatda foydasiz, eng yomonida
        // "hammasi normal" degan yolg'on ishonch beradi.
        let triggeredAlerts = [];
        const hasVitals = parsed.temperature != null || parsed.blood_pressure ||
                          parsed.pulse != null || parsed.respiration != null ||
                          parsed.saturation != null;
        if (hasVitals) {
          try {
            const va = vitalAnomaly.handler({
              temperature: parsed.temperature ?? null,
              blood_pressure: parsed.blood_pressure || null,
              pulse: parsed.pulse ?? null,
              respiration: parsed.respiration ?? null,
              saturation: parsed.saturation ?? null,
            });
            triggeredAlerts = va?.alerts || [];
            if (triggeredAlerts.length) {
              saveAlerts(pool, {
                tenantId, patientId: adm.patient_id, admissionId: admission_id,
                sourceKind: 'daily_note', sourceId: id, agentName: 'vital-anomaly',
              }, triggeredAlerts).catch(() => {});
            }
          } catch (aiErr) {
            console.warn('[SAFETY vital-anomaly voice]', aiErr.message);
          }
        }

        res.json({
          success: true,
          data: {
            id, transcription: text, language: stt.language || null,
            extracted: parsed, alerts: triggeredAlerts,
          },
          // Shifokor AI ajratganini TEKSHIRISHI kerakligini bilsin.
          // Ilgari ajratish yiqilganda ham "Obhod yozib olindi" deb
          // xabar berilardi va shifokor bo'sh ko'rsatkichlarni sezmasdi.
          ai_failed: aiFailed,
          vitals_checked: hasVitals,
          recording_saved: !!rec,
          message: aiFailed
            ? 'Obhod yozib olindi, lekin AI ko\'rsatkichlarni ajrata olmadi — qo\'lda to\'ldiring'
            : 'Obhod yozib olindi',
        });
      } catch (e) {
        console.error('[INPATIENT voice]', e);
        res.status(500).json({ success: false, error: e.message });
      }
    }
  );

  // ============================================================
  // BOSQICH H: BO'LIM MUDIRI TASDIQLASH + EPIKRIZ AI + POLIKLINIKAGA YUBORISH
  // ============================================================

  // POST /admissions/:id/head-review — Bo'lim mudiri davolash rejasini tasdiqlaydi
  router.post('/inpatient/admissions/:id/head-review',
    authMiddleware, checkRole('ceo', 'admin', 'doctor'),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const { treatment_plan } = req.body;
        const adm = await qGet(
          'SELECT id FROM admissions WHERE id = $1 AND tenant_id = $2',
          [req.params.id, tenantId]
        );
        if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

        await q(
          `UPDATE admissions
             SET treatment_plan = COALESCE($1, treatment_plan),
                 head_reviewed_by = $2,
                 head_reviewed_at = CURRENT_TIMESTAMP
           WHERE id = $3 AND tenant_id = $4`,
          [treatment_plan || null, req.user?.id || null, req.params.id, tenantId]
        );
        res.json({ success: true, message: 'Bo\'lim mudiri tasdiqladi' });
      } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    }
  );

  // POST /discharges/:id/mark-sent — Poliklinikaga elektron yuborilganini belgilash
  router.post('/inpatient/discharges/:id/mark-sent',
    authMiddleware, checkRole('ceo', 'admin', 'doctor'),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const { polyclinic_ref } = req.body;
        const disch = await qGet(
          `SELECT d.id FROM discharges d
             JOIN admissions a ON a.id = d.admission_id
            WHERE d.id = $1 AND a.tenant_id = $2`,
          [req.params.id, tenantId]
        );
        if (!disch) return res.status(404).json({ success: false, error: 'Chiqarish topilmadi' });

        await q(
          `UPDATE discharges
             SET sent_to_polyclinic_at = CURRENT_TIMESTAMP,
                 polyclinic_ref = $1
           WHERE id = $2`,
          [polyclinic_ref || null, req.params.id]
        );
        res.json({ success: true, message: 'Poliklinikaga yuborildi deb belgilandi' });
      } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    }
  );

  // PATCH /discharges/:id — chiqarish yozuvini tahrirlash (epikriz/o'lim xulosasi)
  router.patch('/inpatient/discharges/:id',
    authMiddleware, checkRole('ceo', 'admin', 'doctor'),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const disch = await qGet(
          `SELECT d.id FROM discharges d
             JOIN admissions a ON a.id = d.admission_id
            WHERE d.id = $1 AND a.tenant_id = $2`,
          [req.params.id, tenantId]
        );
        if (!disch) return res.status(404).json({ success: false, error: 'Chiqarish topilmadi' });

        const { epicrisis_text, death_summary, diagnosis_final, icd10_code,
                recommendations, follow_up_date, auto_generated } = req.body;
        const fields = [];
        const params = [];
        let i = 1;
        if (epicrisis_text !== undefined) { fields.push(`epicrisis_text = $${i++}`); params.push(epicrisis_text); }
        if (death_summary !== undefined) { fields.push(`death_summary = $${i++}`); params.push(death_summary); }
        if (diagnosis_final !== undefined) { fields.push(`diagnosis_final = $${i++}`); params.push(diagnosis_final); }
        if (icd10_code !== undefined) { fields.push(`icd10_code = $${i++}`); params.push(icd10_code); }
        if (recommendations !== undefined) { fields.push(`recommendations = $${i++}`); params.push(recommendations); }
        if (follow_up_date !== undefined) { fields.push(`follow_up_date = $${i++}`); params.push(follow_up_date); }
        if (auto_generated !== undefined) { fields.push(`auto_generated = $${i++}`); params.push(!!auto_generated); }

        if (fields.length === 0) return res.status(400).json({ success: false, error: 'O\'zgarish yo\'q' });
        params.push(req.params.id);
        await q(`UPDATE discharges SET ${fields.join(', ')} WHERE id = $${i}`, params);
        res.json({ success: true });
      } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    }
  );

  // ============================================================
  // YANGI: EPIKRIZ AVTO-GENERATSIYA (Bosqich L — AI orkestrator)
  // ============================================================
  // Chiqarish paytida barcha ma'lumotlarni (obhod, dori, lab) yig'ib,
  // AI epicrisis-writer agentiga uzatamiz. Agent 200-350 so'zli epikriz
  // loyihasini yozadi. Shifokor ko'rib chiqib tuzatadi va discharges
  // jadvaliga saqlaydi (bu endpoint faqat matn qaytaradi, saqlamaydi).
  router.post('/inpatient/admissions/:id/generate-epicrisis',
    authMiddleware, checkRole('ceo', 'admin', 'doctor'),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        const admId = req.params.id;

        const adm = await qGet(
          `SELECT a.id, a.patient_id, a.patient_name, a.admission_date, a.discharge_date,
                  a.diagnosis_initial, a.diagnosis_final, a.attending_doctor_name,
                  w.name AS ward_name, w.department,
                  p.first_name || ' ' || COALESCE(p.last_name, '') AS full_name,
                  p.birth_date, p.gender, p.medical_record_number
           FROM admissions a
           LEFT JOIN wards w    ON w.id = a.ward_id AND w.tenant_id = a.tenant_id
           LEFT JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
           WHERE a.id = $1 AND a.tenant_id = $2`,
          [admId, tenantId]
        );
        if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

        const days = await q(
          `SELECT date, temperature, blood_pressure, pulse, complaints, treatment_plan
           FROM daily_notes
           WHERE tenant_id = $1 AND admission_id = $2
           ORDER BY date ASC, created_at ASC`,
          [tenantId, admId]
        );
        const meds = await q(
          `SELECT medicine_name, dosage, route, frequency
           FROM prescriptions
           WHERE tenant_id = $1 AND admission_id = $2
           ORDER BY created_at ASC`,
          [tenantId, admId]
        );
        // Labs — statsionar davri ichida buyurilganlar
        const labs = await q(
          `SELECT lo.test_type, lr.conclusion
           FROM lab_orders lo
           LEFT JOIN lab_results lr ON lr.lab_order_id = lo.id AND lr.tenant_id = lo.tenant_id
           WHERE lo.tenant_id = $1 AND lo.patient_id = $2
             AND lo.ordered_at BETWEEN $3 AND COALESCE($4, NOW())
           ORDER BY lo.ordered_at ASC`,
          [tenantId, adm.patient_id, adm.admission_date, adm.discharge_date]
        );

        const orchestrator = await import('../../ai/orchestrator.js');
        const result = await orchestrator.executeAgent(
          'epicrisis-writer',
          {
            patient: {
              full_name: adm.full_name || adm.patient_name,
              birth_date: adm.birth_date,
              gender: adm.gender,
              mrn: adm.medical_record_number,
            },
            admission: {
              admission_date: adm.admission_date,
              discharge_date: adm.discharge_date,
              diagnosis_initial: adm.diagnosis_initial,
              diagnosis_final: adm.diagnosis_final,
              department: adm.department || adm.ward_name,
              attending_doctor: adm.attending_doctor_name,
            },
            daily_notes: days,
            prescriptions: meds,
            labs: labs,
          },
          { tenantId, user: req.user, requestId: req.correlationId || null }
        );

        if (!result.success) {
          return res.status(500).json({ success: false, error: result.error || 'AI xatosi', code: result.code });
        }
        res.json({
          success: true,
          epicrisis_text: result.data.epicrisis_text,
          source_stats: result.data.source_stats,
          note: 'Bu — AI loyihasi. Shifokor ko\'rib tuzatib imzolashi kerak.',
        });
      } catch (e) {
        console.error('[EPIKRIZ]', e);
        res.status(500).json({ success: false, error: e.message });
      }
    }
  );

  // ============================================================
  // YANGI: STATSIONAR TAYYORLASH NAVBATI (Bosqich J)
  // ============================================================
  // Doktor yotqizishga tavsiya bergan bemorlar — kutayotganlar ro'yxati.
  // /wards/board yotqizish dialogida shu ro'yxatdan bemor tanlanadi.
  router.get('/inpatient/pending-admissions', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const rows = await q(
        `SELECT a.id, a.appointment_id, a.patient_id, a.patient_name, a.phone,
                a.scheduled_at, a.doctor_name, a.notes,
                a.payment_status, a.amount::float8 AS amount,
                p.medical_record_number, p.district, p.address,
                p.allergies, p.blood_group,
                c.next_step_data,
                c.data_json AS consultation_data,
                (SELECT 1 FROM patient_consents pc
                   WHERE pc.tenant_id = a.tenant_id AND pc.patient_id = a.patient_id
                   LIMIT 1) IS NOT NULL AS consent_signed,
                (SELECT 1 FROM service_contracts sc
                   WHERE sc.tenant_id = a.tenant_id AND sc.patient_id = a.patient_id
                   LIMIT 1) IS NOT NULL AS contract_signed
         FROM appointments a
         LEFT JOIN patients p              ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
         LEFT JOIN patient_consultations c ON c.appointment_id = a.id AND c.tenant_id = a.tenant_id
         WHERE a.tenant_id = $1 AND a.status = 'pending_admission'
         ORDER BY a.scheduled_at ASC LIMIT 100`,
        [tenantId]
      );
      res.json({ success: true, patients: rows });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Hamshira ish stoli: aktiv bemorlar, oxirgi vital, dori ijrosi va alertlar.
  router.get('/inpatient/nursing-board', authMiddleware,
    checkRole('ceo', 'admin', 'doctor', 'nurse'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const rows = await q(
        `SELECT a.id AS admission_id, a.patient_id, a.patient_name, a.admission_date,
                a.diagnosis_initial, a.diet_number, a.attending_doctor_name,
                w.name AS ward_name, b.bed_number,
                n.created_at AS vital_recorded_at, n.temperature, n.blood_pressure,
                n.pulse, n.respiration, n.saturation,
                (SELECT COUNT(*)::int FROM prescriptions p
                  WHERE p.tenant_id = a.tenant_id AND p.admission_id = a.id
                    AND p.status = 'active') AS active_medicines,
                (SELECT COUNT(*)::int FROM prescription_executions pe
                  WHERE pe.tenant_id = a.tenant_id AND pe.admission_id = a.id
                    AND pe.executed_at >= CURRENT_DATE) AS medicines_given_today,
                (SELECT COUNT(*)::int FROM ai_alerts al
                  WHERE al.tenant_id = a.tenant_id AND al.admission_id = a.id
                    AND al.resolved_at IS NULL) AS unresolved_alerts
           FROM admissions a
           LEFT JOIN wards w ON w.id = a.ward_id AND w.tenant_id = a.tenant_id
           LEFT JOIN beds b ON b.id = a.bed_id AND b.tenant_id = a.tenant_id
           LEFT JOIN LATERAL (
             SELECT dn.created_at, dn.temperature, dn.blood_pressure,
                    dn.pulse, dn.respiration, dn.saturation
               FROM daily_notes dn
              WHERE dn.tenant_id = a.tenant_id AND dn.admission_id = a.id
              ORDER BY dn.created_at DESC LIMIT 1
           ) n ON TRUE
          WHERE a.tenant_id = $1 AND a.status = 'active'
          ORDER BY w.name NULLS LAST, b.bed_number NULLS LAST`,
        [tenantId]
      );
      res.json({ success: true, patients: rows });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Hamshira klinik tashxis/rejani o'zgartirmasdan vital va parvarish izohini kiritadi.
  router.post('/inpatient/admissions/:id/nursing-observations', authMiddleware,
    checkRole('ceo', 'admin', 'doctor', 'nurse'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const adm = await qGet(
        `SELECT id, patient_id FROM admissions
          WHERE id = $1 AND tenant_id = $2 AND status = 'active'`,
        [req.params.id, tenantId]
      );
      if (!adm) return res.status(404).json({ success: false, error: 'Aktiv yotqizish topilmadi' });

      const num = (value, min, max, label) => {
        if (value === undefined || value === null || value === '') return null;
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
          const err = new Error(`${label} noto'g'ri`); err.status = 400; throw err;
        }
        return parsed;
      };
      const temperature = num(req.body?.temperature, 25, 45, 'Harorat');
      const pulse = num(req.body?.pulse, 20, 250, 'Puls');
      const respiration = num(req.body?.respiration, 5, 80, 'Nafas');
      const saturation = num(req.body?.saturation, 40, 100, 'Saturatsiya');
      const bloodPressure = String(req.body?.blood_pressure || '').trim() || null;
      if (bloodPressure && !/^\d{2,3}\/\d{2,3}$/.test(bloodPressure)) {
        return res.status(400).json({ success: false, error: 'Qon bosimi 120/80 formatida bo‘lsin' });
      }
      const notes = String(req.body?.notes || '').trim().slice(0, 2000) || null;
      if ([temperature, pulse, respiration, saturation, bloodPressure, notes].every((v) => v == null)) {
        return res.status(400).json({ success: false, error: 'Kamida bitta kuzatuv kiriting' });
      }

      const id = uuidv4();
      await q(
        `INSERT INTO daily_notes
          (id, tenant_id, admission_id, patient_id, nurse_id, nurse_name, date, shift,
           temperature, blood_pressure, pulse, respiration, saturation, notes)
         VALUES ($1,$2,$3,$4,$5,$6,CURRENT_DATE,$7,$8,$9,$10,$11,$12,$13)`,
        [id, tenantId, adm.id, adm.patient_id, req.user?.id || null,
         req.user?.name || req.user?.username || 'Hamshira', req.body?.shift || null,
         temperature, bloodPressure, pulse, respiration, saturation, notes]
      );
      res.status(201).json({ success: true, observation_id: id });
    } catch (e) {
      res.status(e.status || 500).json({ success: false, error: e.message });
    }
  });

  // ============================================================
  // DIGIMED TIBBIY TARIX (7 TA SHABLON) ENDPOINTLARI
  // ============================================================

  // 1 & 2. JARROHLIK VA TUG'RUQ BAYONNOMALARI
  router.get('/inpatient/admissions/:id/operation-protocols', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const rows = await q(
        `SELECT * FROM operation_protocols WHERE admission_id = $1 AND tenant_id = $2 ORDER BY created_at DESC`,
        [req.params.id, tenantId]
      );
      res.json({ success: true, protocols: rows });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  router.post('/inpatient/operation-protocols', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const b = req.body || {};
      if (!b.admission_id || !b.surgery_name) {
        return res.status(400).json({ success: false, error: 'admission_id va surgery_name talab qilinadi' });
      }
      const adm = await qGet(`SELECT patient_id FROM admissions WHERE id = $1 AND tenant_id = $2`, [b.admission_id, tenantId]);
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const id = uuidv4();
      await q(
        `INSERT INTO operation_protocols (
           id, tenant_id, admission_id, patient_id, surgery_name,
           surgeon_name, assistant_name, anesthesiologist_name, scrub_nurse_name,
           anesthesia_type, start_time, end_time, blood_loss_ml, transfusion_details,
           preoperative_diagnosis, postoperative_diagnosis, operation_description,
           histology_sample, drainage, complications, newborn_gender, newborn_weight_gr,
           newborn_height_cm, apgar_score, placenta_status, raw_text
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)`,
        [
          id, tenantId, b.admission_id, adm.patient_id || b.patient_id || null, b.surgery_name,
          b.surgeon_name || req.user?.name || null, b.assistant_name || null, b.anesthesiologist_name || null, b.scrub_nurse_name || null,
          b.anesthesia_type || null, b.start_time || new Date(), b.end_time || null, Number(b.blood_loss_ml) || 0, b.transfusion_details || null,
          b.preoperative_diagnosis || null, b.postoperative_diagnosis || null, b.operation_description || null,
          Boolean(b.histology_sample), b.drainage || null, b.complications || null, b.newborn_gender || null,
          b.newborn_weight_gr ? Number(b.newborn_weight_gr) : null, b.newborn_height_cm ? Number(b.newborn_height_cm) : null,
          b.apgar_score || null, b.placenta_status || null, b.raw_text || null
        ]
      );
      res.status(201).json({ success: true, id });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // 3 & 4. KLINIK TASHXIS ASOSI VA OPERATSIYA OLDI EPIKRIZI
  router.get('/inpatient/admissions/:id/clinical-diagnoses', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const rows = await q(
        `SELECT * FROM clinical_diagnoses WHERE admission_id = $1 AND tenant_id = $2 ORDER BY created_at DESC`,
        [req.params.id, tenantId]
      );
      res.json({ success: true, diagnoses: rows });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  router.post('/inpatient/clinical-diagnoses', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const b = req.body || {};
      if (!b.admission_id) {
        return res.status(400).json({ success: false, error: 'admission_id talab qilinadi' });
      }
      const adm = await qGet(`SELECT patient_id FROM admissions WHERE id = $1 AND tenant_id = $2`, [b.admission_id, tenantId]);
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const id = uuidv4();
      await q(
        `INSERT INTO clinical_diagnoses (
           id, tenant_id, admission_id, patient_id, doctor_id, doctor_name,
           complaints, anamnesis, objective_status, clinical_diagnosis, diagnosis_basis,
           preop_epicrisis, planned_operation, anesthesia_plan, raw_text
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          id, tenantId, b.admission_id, adm.patient_id || b.patient_id || null, req.user?.id || null, req.user?.name || null,
          b.complaints || null, b.anamnesis || null, b.objective_status || null, b.clinical_diagnosis || null, b.diagnosis_basis || null,
          b.preop_epicrisis || null, b.planned_operation || null, b.anesthesia_plan || null, b.raw_text || null
        ]
      );
      res.status(201).json({ success: true, id });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // 5 & 6. KASALLIK TARIXIDAN KO'CHIRMA (027-FORMA VY PISKA)
  router.get('/inpatient/admissions/:id/case-extracts', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const rows = await q(
        `SELECT * FROM medical_case_extracts WHERE admission_id = $1 AND tenant_id = $2 ORDER BY created_at DESC`,
        [req.params.id, tenantId]
      );
      res.json({ success: true, case_extracts: rows });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  router.post('/inpatient/case-extracts', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const b = req.body || {};
      if (!b.admission_id) {
        return res.status(400).json({ success: false, error: 'admission_id talab qilinadi' });
      }
      const adm = await qGet(`SELECT patient_id FROM admissions WHERE id = $1 AND tenant_id = $2`, [b.admission_id, tenantId]);
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const id = uuidv4();
      await q(
        `INSERT INTO medical_case_extracts (
           id, tenant_id, admission_id, patient_id, doctor_id, doctor_name,
           admission_complaints, anamnesis_summary, examinations_summary, treatment_summary,
           surgery_summary, final_diagnosis, complications, condition_at_discharge,
           recommendations, raw_text
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          id, tenantId, b.admission_id, adm.patient_id || b.patient_id || null, req.user?.id || null, req.user?.name || null,
          b.admission_complaints || null, b.anamnesis_summary || null, b.examinations_summary || null, b.treatment_summary || null,
          b.surgery_summary || null, b.final_diagnosis || null, b.complications || null, b.condition_at_discharge || null,
          b.recommendations || null, b.raw_text || null
        ]
      );
      res.status(201).json({ success: true, id });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
  });

  // 7. AI SCRIBE: OVOZLI VA MATNLI DIKTANTNI SHABLONGA AVTO-TO'LDIRISH
  router.post('/inpatient/ai-history-fill', authMiddleware, checkRole('ceo', 'admin', 'doctor'), async (req, res) => {
    try {
      const { template_type, raw_text } = req.body || {};
      if (!raw_text || !raw_text.trim()) {
        return res.status(400).json({ success: false, error: 'Matn (raw_text) kiritilmadi' });
      }
      // Sonlarni so'zdan raqamga ("bir yuz yigirma sakkizga seksen" -> 128/80) — qoidalar va model shuni ko'radi.
      const text = normalizeUzbekNumbers(String(raw_text).trim());

      // Qoidalar va regex orqali tibbiy parametrlarni ajratib olish (mustahkam asos)
      const extracted = {};

      // Bosim: faqat "bosim"/"AD" so'zidan keyin (ilgari har qanday ikki son "12 20" ham bosim deb olinardi)
      const bpRule = extractBP(text);
      if (bpRule) extracted.blood_pressure = bpRule;
      const vit = extractVitals(text);

      const tempMatch = text.match(/(?:t°?|tana\s*harorat[a-z]*|harorat[a-z]*|temperatura[a-z]*)[:\s]*(\d{2}(?:[.,]\d)?)/i);
      if (tempMatch) extracted.temperature = parseFloat(tempMatch[1].replace(',', '.'));

      const pulseMatch = text.match(/(?:puls|ps|yurak\s*urishi)[:\s]*(\d{2,3})/i);
      if (pulseMatch) extracted.pulse = parseInt(pulseMatch[1], 10);

      const satMatch = text.match(/(?:saturatsiya|spo2)[:\s]*(\d{2,3})%?/i);
      if (satMatch) extracted.saturation = parseInt(satMatch[1], 10);

      const bloodLossMatch = text.match(/(?:qon\s*yo['`]?qotish|yo['`]?qotilgan\s*qon)[:\s]*(\d+)\s*(?:ml|millilitr)?/i);
      if (bloodLossMatch) extracted.blood_loss_ml = parseInt(bloodLossMatch[1], 10);

      const babyWeight = text.match(/(?:vazni|og['`]?irligi)[:\s]*(\d{3,4})\s*(?:gr|gramm|g)?/i);
      if (babyWeight) extracted.newborn_weight_gr = parseInt(babyWeight[1], 10);

      const babyHeight = text.match(/(?:bo['`]?yi)[:\s]*(\d{2})\s*(?:sm|santimetr)?/i);
      if (babyHeight) extracted.newborn_height_cm = parseInt(babyHeight[1], 10);

      const apgarMatch = text.match(/apgar[:\s]*(\d{1,2}[\/-]\d{1,2})/i);
      if (apgarMatch) extracted.apgar_score = apgarMatch[1];

      const extractSection = (keywords) => {
        const regex = new RegExp(`(?:${keywords.join('|')})[:\\s]+([^\\n.;]+(?:[\\n.;][^\\n.;]+){0,3})`, 'i');
        const m = text.match(regex);
        return m ? m[1].trim() : null;
      };

      extracted.complaints = extractSection(['shikoyat', 'shikoyatlari', 'ogriq', 'og\'riq']) || (template_type === 'stat_doctor' ? text.slice(0, 300) : null);
      extracted.anamnesis = extractSection(['anamnez', 'tarixi', 'kasallik tarixi', 'kechirgan kasalliklari']);
      extracted.diagnosis = extractSection(['tashxis', 'dastlabki tashxis', 'klinik tashxis', 'yakuniy tashxis']);
      extracted.plan = extractSection(['reja', 'davolash rejasi', 'tavsiya', 'tavsiyalar', 'muolaja']);
      extracted.operation_description = extractSection(['operatsiya tavsifi', 'jarrohlik bayoni', 'operatsiya']);

      // Qoida topgan hayotiy ko'rsatkichlar LLM natijasidan USTUN bo'lishi uchun saqlab qo'yamiz
      const ruleNumeric = {};
      for (const k of ['blood_pressure', 'temperature', 'pulse', 'saturation', 'blood_loss_ml', 'newborn_weight_gr', 'newborn_height_cm', 'apgar_score']) {
        if (extracted[k] !== undefined) ruleNumeric[k] = extracted[k];
      }
      for (const k of ['temperature', 'pulse', 'saturation']) { if (vit[k] !== undefined) { extracted[k] = vit[k]; ruleNumeric[k] = vit[k]; } }

      // LLM orqali chuqur tahlil qilishga urinish (agar tayyor bo'lsa)
      let structured = false;
      let warnings = [];
      try {
        const { llm } = await import('../../ai/engines/llm.js');
        const schemaHint = template_type === 'operation_protocol'
          ? '{"surgery_name":"","surgeon_name":"","anesthesia_type":"","blood_loss_ml":0,"operation_description":"","newborn_gender":"","newborn_weight_gr":0,"apgar_score":""}'
          : template_type === 'clinical_diagnosis'
          ? '{"complaints":"","anamnesis":"","objective_status":"","clinical_diagnosis":"","diagnosis_basis":"","preop_epicrisis":"","planned_operation":""}'
          : template_type === 'case_extract'
          ? '{"admission_complaints":"","anamnesis_summary":"","examinations_summary":"","treatment_summary":"","final_diagnosis":"","recommendations":""}'
          : '{"complaints":"","anamnesis_morbi":"","anamnesis_vitae":"","status_praesens":"","preliminary_diagnosis":"","treatment_plan":""}';

        const sysPrompt = `Siz tibbiyot bo'yicha sun'iy intellekt assistantsiz. Shifokor diktanti matnidan quyidagi JSON strukturada ma'lumotlarni ajratib bering. Faqat toza JSON formatida javob bering, hech qanday qo'shimcha so'zsiz.\nNamuna: ${schemaHint}`;
        const llmResult = await llm(sysPrompt, text, { temperature: 0.1 });
        if (isStructuredResult(llmResult)) {
          // Diktantda yo'q qiymat tushmasin; modelning bo'sh/0 qiymati qoida topganini o'chirmasin.
          const { data, removed } = groundScribeResult(llmResult, text);
          for (const [k, v] of Object.entries(data)) {
            if (v !== null && v !== undefined && v !== '' && v !== 0) extracted[k] = v;
          }
          Object.assign(extracted, ruleNumeric);
          warnings = groundingWarnings(removed);
          structured = true;
        }
      } catch (e) {
        // Fallback qoidalari extract qilib beradi; mijoz buni `structured: false` dan biladi
        console.warn('[AI-HISTORY-FILL] LLM xatosi:', e.message);
      }

      res.json({
        success: true,
        template_type,
        data: extracted,
        structured,
        grounding_warnings: warnings,
        raw_text: text
      });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  return router;
}
