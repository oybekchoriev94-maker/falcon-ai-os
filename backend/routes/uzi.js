// ============================================================
// FALCON AI OS — UZI Diagnostika va Avtomatlashtirish Moduli
// Oqtosh Klinikasi UZI apparatlari (Mindray, Resona, Samsung)
// Ovozli diktant (STT), aqlli avtoto'ldirish, norma shablonlari,
// rasmiy blank chop etish va kunlik kassa jurnali
// ============================================================

import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { transcribe, llm } from '../../ai/orchestrator.js';
import { normalizeNumbersInText } from '../services/itn-normalizer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Matndan UZI parametrlarini tezkor (regex/geyristik) ajratib olish.
 * LLM sekin ishlaganda yoki javob bermaganda ham shifokor aytgan sonlar
 * 100% o'z kataklariga tushishini kafolatlaydi.
 */
function extractHeuristicUziData(text, templateKey) {
  const data = {};
  if (!text) return data;
  const t = String(text).toLowerCase();

  // 1. Qorin bo'shlig'i va buyraklar (OBP)
  if (templateKey === 'obp') {
    const mLiverR = t.match(/(?:jigar|печен).*?(?:o['ʼ`]?ng|прав).*?(\d+)/) || t.match(/(?:o['ʼ`]?ng bo['ʼ`]?lagi|правая доля).*?(\d+)/);
    if (mLiverR) data.liver_right_mm = Number(mLiverR[1]);

    const mLiverL = t.match(/(?:jigar|печен).*?(?:chap|лев).*?(\d+)/) || t.match(/(?:chap bo['ʼ`]?lagi|левая доля).*?(\d+)/);
    if (mLiverL) data.liver_left_mm = Number(mLiverL[1]);

    const mGb = t.match(/(?:o['ʼ`]?t|желчн).*?(\d+)\s*[xх*]\s*(\d+)/);
    if (mGb) {
      data.gb_length_mm = Number(mGb[1]);
      data.gb_width_mm = Number(mGb[2]);
    }

    const mWall = t.match(/(?:devor|стенк).*?(\d+(?:\.\d+)?)/);
    if (mWall) data.gb_wall_mm = Number(mWall[1]);

    const mPanc = t.match(/(?:oshqozon|поджелуд).*?(?:bosh|головк).*?(\d+)/);
    if (mPanc) data.panc_head_mm = Number(mPanc[1]);

    const mSpleen = t.match(/(?:taloq|селезен).*?(\d+)\s*[xх*]\s*(\d+)/);
    if (mSpleen) data.spleen_size_mm = `${mSpleen[1]}х${mSpleen[2]} мм`;

    const mKidR = t.match(/(?:o['ʼ`]?ng buyrak|прав.*почк).*?(\d+)\s*[xх*]\s*(\d+)/);
    if (mKidR) data.right_kidney_size = `${mKidR[1]}х${mKidR[2]} мм`;
    const mKidL = t.match(/(?:chap buyrak|лев.*почк).*?(\d+)\s*[xх*]\s*(\d+)/);
    if (mKidL) data.left_kidney_size = `${mKidL[1]}х${mKidL[2]} мм`;
  }

  // 2. Homiladorlik I trimestr
  if (templateKey === 'pregnancy_1') {
    const mEgg = t.match(/(?:diametr|плодн.*яйц).*?(\d+(?:\.\d+)?)/);
    if (mEgg) data.egg_diameter_mm = Number(mEgg[1]);
    const mKtr = t.match(/(?:ktr|ктр).*?(\d+(?:\.\d+)?)/);
    if (mKtr) data.ktr_mm = Number(mKtr[1]);
    const mWeeks = t.match(/(\d+)\s*(?:hafta|недел)/) || t.match(/(?:hafta|недел).*?(\d+)/);
    if (mWeeks) data.weeks = Number(mWeeks[1]);
  }

  // 3. Prenatal skrining (II-III trimestr)
  if (templateKey === 'prenatal_screening') {
    const mBpr = t.match(/(?:bpr|бпр).*?(\d+)/);
    if (mBpr) data.bpr_mm = Number(mBpr[1]);
    const mHead = t.match(/(?:bosh aylanasi|окружность головы|ог).*?(\d+)/);
    if (mHead) data.head_circ_mm = Number(mHead[1]);
    const mAbdom = t.match(/(?:qorin aylanasi|окружность живота|ож).*?(\d+)/);
    if (mAbdom) data.abdom_circ_mm = Number(mAbdom[1]);
    const mFemur = t.match(/(?:son suyagi|бедр).*?(\d+)/);
    if (mFemur) {
      data.femur_left_mm = Number(mFemur[1]);
      data.femur_right_mm = Number(mFemur[1]);
    }
    const mHeart = t.match(/(?:yurak|сердцебиени|чсс).*?(\d{2,3})/);
    if (mHeart) data.heart_rate = Number(mHeart[1]);
  }

  // 4. Kichik chanoq va Ginekologiya
  if (templateKey === 'ginekologiya') {
    const mEndo = t.match(/(?:endometriy|эндометри).*?(\d+(?:\.\d+)?)/);
    if (mEndo) data.endometrium_mm = Number(mEndo[1]);
    const mSize = t.match(/(\d{2})\s*[xх*]\s*(\d{2})\s*[xх*]\s*(\d{2})/);
    if (mSize) {
      data.uterus_long_mm = Number(mSize[1]);
      data.uterus_thick_mm = Number(mSize[2]);
      data.uterus_width_mm = Number(mSize[3]);
    }
  }

  // 5. Prostata bezi
  if (templateKey === 'prostata') {
    const mVol = t.match(/(?:hajmi|объем).*?(\d+(?:\.\d+)?)/);
    if (mVol) data.prostate_volume_cm3 = Number(mVol[1]);
    const mRes = t.match(/(?:qoldiq|остаточн).*?(\d+)/);
    if (mRes) data.residual_urine_ml = Number(mRes[1]);
  }

  // 6. Xulosa (Conclusion)
  const mConc = text.match(/(?:xulosa|заключени[ея]):?\s*([^.]+)/i);
  if (mConc) {
    data.conclusion = mConc[1].trim();
  }

  return data;
}

export default function uziRoutes(pool, authMiddleware, checkRole, upload) {
  const router = Router();

  function getTenantId(req) {
    return req.user?.tenant_id || req.tenant_id;
  }

  // Load UZI definitions from constants
  let uziDefs = null;
  const defPath = path.join(__dirname, '../constants/uzi_definitions.json');
  try {
    if (fs.existsSync(defPath)) {
      uziDefs = JSON.parse(fs.readFileSync(defPath, 'utf-8'));
    }
  } catch (err) {
    console.warn('[UZI] uzi_definitions.json yuklashda xatolik:', err.message);
  }

  // Ensure uzi_journal table exists in PostgreSQL
  async function ensureUziJournalTable() {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS uzi_journal (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id TEXT NOT NULL,
          patient_name TEXT NOT NULL,
          patient_id UUID,
          organ TEXT NOT NULL,
          device_model TEXT NOT NULL,
          price NUMERIC DEFAULT 0,
          payment_status TEXT DEFAULT 'paid',
          doctor_name TEXT,
          doctor_id UUID,
          report_id UUID,
          signed BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_uzi_journal_tenant_date ON uzi_journal(tenant_id, created_at);
      `);
    } catch (e) {
      console.warn('[UZI TABLE INIT]', e.message);
    }
  }
  ensureUziJournalTable().catch(() => {});

  // 1. GET /templates — Barcha shablonlar va standart normalar
  router.get('/templates', authMiddleware, async (req, res) => {
    try {
      if (!uziDefs) {
        return res.status(500).json({ success: false, error: 'UZI shablonlari topilmadi' });
      }
      res.json({
        success: true,
        clinic_info: uziDefs.clinic_info,
        devices: uziDefs.devices,
        templates: uziDefs.templates,
      });
    } catch (e) {
      console.error('[UZI templates]', e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // 2. POST /ai-fill — Ovozli diktant (STT) yoki matndan avtoto'ldirish
  router.post('/ai-fill',
    authMiddleware,
    upload ? upload.single('audio') : (req, res, next) => next(),
    async (req, res) => {
      try {
        const tenantId = getTenantId(req);
        let text = req.body?.text;
        const templateKey = req.body?.template_key || 'obp';
        const template = uziDefs?.templates?.[templateKey];

        if (!template) {
          return res.status(400).json({ success: false, error: 'Noma\'lum UZI shabloni' });
        }

        // Agar audio yuborilgan bo'lsa — STT (Whisper) orqali matnga o'giramiz
        if (req.file) {
          const stt = await transcribe(req.file.buffer, req.file.originalname || 'uzi_voice.webm', {
            language: req.body?.language || 'uz',
          });
          if (stt.error) {
            return res.status(500).json({ success: false, error: stt.error, code: 'STT_ERROR' });
          }
          text = stt.text;
        }

        if (!text || !text.trim()) {
          return res.status(400).json({ success: false, error: 'Diktant matni yoki audio talab qilinadi' });
        }

        // Inverse Text Normalization: barcha son so'zlarini ("bir yuz qirq besh" -> 145) raqamga aylantiramiz
        text = normalizeNumbersInText(text);

        // LLM uchun maydonlar tavsifi va norma asosini shakllantiramiz
        const fieldsSummary = template.fields.map(f => `"${f.id}": (${f.label}, standart norma: "${f.default}")`).join(',\n');
        
        const prompt = `Siz UZI (ultratovush diagnostikasi) shifokorining ovozli assistentisiz.
Shifokor datchik bilan ko'rayotganda gapirgan diktantidan ko'rsatkichlarni ajratib oling va JSON formatida qaytaring.

SHABLON: "${template.title}"
KERAKLI MAYDONLAR RO'YXATI:
{
${fieldsSummary}
}

QOIDALAR:
1. Shifokor aytgan barcha sonlar, o'lchamlar (mm, sm, hajm) va patologiyalarni tegishli maydoniga joylashtiring.
2. Barcha sonlarni so'z bilan emas, RAQAM bilan yozing (masalan: "yigirma sakkiz" -> 28).
3. Agar shifokor biror maydonni aytmagan bo'lsa yoki "norma/toza" desa, shablonning standart norma qiymatini saqlang.
4. "conclusion" maydonida olingan natijalarga asoslangan aniq, savodli tibbiy xulosa yozing (rus yoki o'zbek tilida).
5. Faqat to'g'ri JSON qaytaring, boshqa ortiqcha matn yozmang.`;

        const llmResult = await llm(prompt, text, { temperature: 0.1, timeoutMs: 12000 }).catch(e => {
          console.warn('[UZI AI-FILL LLM Error]', e.message);
          return null;
        });

        let parsedData = {};
        if (llmResult && typeof llmResult === 'object') {
          parsedData = llmResult;
        } else if (typeof llmResult === 'string') {
          try {
            const cleanJson = llmResult.replace(/```json/g, '').replace(/```/g, '').trim();
            parsedData = JSON.parse(cleanJson);
          } catch (jsonErr) {
            console.warn('[UZI AI-FILL JSON parse]', jsonErr.message);
          }
        }

        // Matndagi sonlarni geyristik (aniq) ajratib olib birlashtiramiz
        const heuristicData = extractHeuristicUziData(text, templateKey);
        const mergedData = { ...parsedData, ...heuristicData };

        // Barcha maydonlar mavjudligini kafolatlaymiz
        const finalData = {};
        template.fields.forEach(f => {
          finalData[f.id] = mergedData[f.id] !== undefined ? mergedData[f.id] : f.default;
        });

        res.json({
          success: true,
          transcript: text,
          template_key: templateKey,
          data: finalData,
        });
      } catch (e) {
        console.error('[UZI ai-fill]', e);
        res.status(500).json({ success: false, error: e.message });
      }
    }
  );

  // 3. POST /save — UZI xulosasini saqlash va kassa jurnaliga kiritish
  router.post('/save', authMiddleware, async (req, res) => {
    const client = await pool.connect();
    try {
      const tenantId = getTenantId(req);
      const {
        patient_name,
        patient_id,
        template_key,
        device_model,
        data,
        price,
        raw_transcript,
      } = req.body || {};

      if (!patient_name || !template_key || !data) {
        return res.status(400).json({ success: false, error: 'Bemor ismi, shablon va ma\'lumotlar talab qilinadi' });
      }

      const template = uziDefs?.templates?.[template_key];
      const templateTitle = template?.title || 'УЗИ исследование';
      const rawDocName = req.user?.full_name || req.user?.name || req.user?.username || 'Shifokor';
      const doctorName = (rawDocName && !rawDocName.includes('undefined')) ? rawDocName.trim() : (req.user?.username || 'Shifokor');
      const reportId = uuidv4();

      await client.query('BEGIN');

      // 1. medical_reports jadvaliga yozish
      await client.query(`
        INSERT INTO medical_reports 
          (id, tenant_id, patient_name, doctor_name, specialization, specialization_label, data_json, patient_id, created_at)
        VALUES 
          ($1, $2, $3, $4, 'uzi', $5, $6::jsonb, $7, NOW())
      `, [
        reportId,
        tenantId,
        patient_name,
        doctorName,
        templateTitle,
        JSON.stringify(data),
        patient_id || null,
      ]);

      // 2. patient_consultations jadvaliga yozish (agar mavjud bo'lsa)
      try {
        await client.query(`
          INSERT INTO patient_consultations
            (id, tenant_id, doctor_id, patient_name, raw_text, data_json, patient_id, status, created_at)
          VALUES
            ($1, $2, $3, $4, $5, $6::jsonb, $7, 'confirmed', NOW())
        `, [
          uuidv4(),
          tenantId,
          req.user?.id || null,
          patient_name,
          raw_transcript || 'UZI Tekshiruvi',
          JSON.stringify(data),
          patient_id || null,
        ]);
      } catch (errConsult) {
        // Consultations jadvali ixtiyoriy
      }

      // 3. uzi_journal (kassa ro'yxati) jadvaliga yozish
      const journalPrice = Number(price) || 80000;
      await client.query(`
        INSERT INTO uzi_journal
          (tenant_id, patient_name, patient_id, organ, device_model, price, doctor_name, doctor_id, report_id, signed)
        VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
      `, [
        tenantId,
        patient_name,
        patient_id || null,
        templateTitle,
        device_model || template?.default_device || 'MINDRAY CONSONA I9',
        journalPrice,
        doctorName,
        req.user?.id || null,
        reportId,
      ]);

      await client.query('COMMIT');

      res.json({
        success: true,
        report_id: reportId,
        message: 'UZI xulosasi muvaffaqiyatli saqlandi va jurnalga qayd etildi',
      });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[UZI save error]', e);
      res.status(500).json({ success: false, error: e.message });
    } finally {
      client.release();
    }
  });

  // 4. GET /history — Shifokorning so'nggi UZI hisobotlari
  router.get('/history', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const limit = Math.min(Number(req.query.limit) || 20, 100);
      const { rows } = await pool.query(`
        SELECT id, patient_name, doctor_name, specialization_label, data_json, created_at
        FROM medical_reports
        WHERE tenant_id = $1 AND specialization = 'uzi'
        ORDER BY created_at DESC
        LIMIT $2
      `, [tenantId, limit]);

      res.json({ success: true, reports: rows });
    } catch (e) {
      console.error('[UZI history]', e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // 5. GET /journal — Kunlik UZI kassa jurnali (Daftar ko'rinishi)
  router.get('/journal', authMiddleware, async (req, res) => {
    try {
      const tenantId = getTenantId(req);
      const date = req.query.date || new Date().toISOString().slice(0, 10);
      const { rows } = await pool.query(`
        SELECT id, patient_name, organ, device_model, price, payment_status, doctor_name, signed, created_at
        FROM uzi_journal
        WHERE tenant_id = $1 AND date(created_at AT TIME ZONE 'Asia/Tashkent') = $2::date
        ORDER BY created_at DESC
      `, [tenantId, date]);

      const totalRevenue = rows.reduce((sum, r) => sum + Number(r.price || 0), 0);

      res.json({
        success: true,
        date,
        count: rows.length,
        total_revenue: totalRevenue,
        entries: rows,
      });
    } catch (e) {
      console.error('[UZI journal]', e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  return router;
}
