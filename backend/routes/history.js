// ============================================================
// "Istoriya" sahifasi: 003 bo'limlari holati va ovozli qoralama -> tasdiqlash.
//
// QOIDA: ovozdan kelgan hech narsa shifokor tasdiqlamaguncha kartaga (daily_notes) va chop etishga tushmaydi.
// ============================================================

import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  SECTIONS, parseKundalikChecks, extractExamText, sanitizeChecks, composeChecks, publicChecks, OBJECTIVE_KEYS,
} from '../../ai/protocols/form003-sections.js';
import {
  SECTION_FIELDS, parseSection, sanitizeSection, confirmError, publicFields,
} from '../../ai/protocols/form003-fields.js';
import { writeSectionRecord } from '../services/history-records.js';
import { generateForm096Pdf } from '../services/form096Generator.js';
import { normalizeUzbekNumbers } from '../../ai/core/uz-numbers.js';
import { extractVitals } from '../../ai/core/clinical-extract.js';
import { restoreUzbekApostrophes } from '../../ai/core/uz-medical-orthography.js';
import { vitalAnomaly } from '../../ai/agents/safety-agents.js';
import { groundScribeResult } from '../services/scribe-guard.js';
import { saveAlerts } from '../services/alerts.js';
import { runWithTenantDbContext } from '../request-tenant-context.js';
import { validateManualVitals, shiftNow } from './inpatient.js';

const VITALS = ['temperature', 'blood_pressure', 'pulse', 'respiration', 'saturation'];
const TEXTS = ['complaints', 'objective_note', 'treatment_plan'];
const ROLES = ['ceo', 'admin', 'doctor'];

const userName = (req) => req.user?.name || req.user?.username || null;
const parseData = (v) => (typeof v === 'string' ? JSON.parse(v) : v || {});
const localDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: process.env.TZ || 'Asia/Tashkent' }).format(new Date(d));

/** Mijoz yoki agentdan kelgan qiymatlarni qoralama shakliga keltiradi */
function draftFields(input) {
  const out = {};
  for (const k of VITALS) out[k] = input?.[k] ?? null;
  for (const k of TEXTS) out[k] = String(input?.[k] ?? '').slice(0, 4000).trim();
  out.checks = sanitizeChecks(input?.checks);
  return out;
}

/** Diktant -> qoralama. Ko'rsatkich va belgilar QOIDA bilan; erkin matn (shikoyat, reja) agentdan, tekshirilgan. */
export async function buildKundalikDraft(text, run) {
  const vitals = extractVitals(normalizeUzbekNumbers(text));
  let free = {};
  let aiFailed = true;
  const extracted = run?.success ? run.data?.extracted : null;
  if (extracted && typeof extracted === 'object') {
    const { data } = groundScribeResult(
      { complaints: extracted.complaints, treatment_plan: extracted.treatment_plan }, text);
    free = {
      complaints: restoreUzbekApostrophes(String(data.complaints ?? '')),
      treatment_plan: restoreUzbekApostrophes(String(data.treatment_plan ?? '')),
    };
    aiFailed = false;
  }
  return { data: draftFields({ ...vitals, ...free, objective_note: extractExamText(text), checks: parseKundalikChecks(text) }), aiFailed };
}

export default function historyRoutes(pool, authMiddleware, checkRole, upload) {
  const router = Router();
  const rows = async (sql, params) => (await pool.query(sql, params)).rows;
  const one = async (sql, params) => (await rows(sql, params))[0] || null;
  const fail = (res, e) => {
    console.error('[HISTORY]', e);
    res.status(500).json({ success: false, error: e.message });
  };

  const findAdmission = (id, tenantId) => one(
    `SELECT a.id, a.patient_id, a.status, a.admission_date, a.diagnosis_initial, a.treatment_plan,
            a.head_reviewed_at, a.attending_doctor_name,
            TRIM(CONCAT(p.last_name, ' ', p.first_name)) AS patient_name, p.medical_record_number
       FROM admissions a JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
      WHERE a.id = $1 AND a.tenant_id = $2`,
    [id, tenantId]
  );

  // Holat: bo'limlar ro'yxati, kutayotgan qoralamalar va tasdiqlangan kundalik
  // 096 uchun alohida jadval yo'q: oxirgi TASDIQLANGAN qoralama — kartaning o'zi
  const latestBirth = async (tenantId, admissionId) => one(
    `SELECT id, data_json, confirmed_by_name AS doctor_name, confirmed_at AS created_at FROM history_drafts
      WHERE tenant_id = $1 AND admission_id = $2 AND section = 'birth' AND status = 'confirmed'
      ORDER BY confirmed_at DESC LIMIT 1`,
    [tenantId, admissionId]
  );

  router.get('/inpatient/admissions/:id/print/096', authMiddleware, checkRole(...ROLES), async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const adm = await findAdmission(req.params.id, tenantId);
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });
      const tenant = await one('SELECT name, legal_name, legal_address, address FROM tenants WHERE id = $1', [tenantId]);
      const patient = adm.patient_id
        ? await one('SELECT * FROM patients WHERE id = $1 AND tenant_id = $2', [adm.patient_id, tenantId])
        : { first_name: adm.patient_name };
      const record = await latestBirth(tenantId, adm.id);
      const pdf = await generateForm096Pdf({
        tenant: tenant || {}, patient: patient || {}, admission: adm,
        data: record ? parseData(record.data_json) : {}, confirmedBy: record?.doctor_name || '',
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="096-forma.pdf"');
      res.send(pdf);
    } catch (e) { fail(res, e); }
  });

  router.get('/inpatient/admissions/:id/history', authMiddleware, checkRole(...ROLES), async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const adm = await findAdmission(req.params.id, tenantId);
      if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });

      const sections = [];
      for (const s of SECTIONS) {
        let count = 0;
        if (s.table) {
          const r = await one(`SELECT COUNT(*) AS n FROM ${s.table} WHERE tenant_id = $1 AND admission_id = $2`, [tenantId, adm.id]);
          count = Number(r?.n || 0);
        } else if (s.key === 'cover') count = 1;
        else if (s.key === 'head_review') count = adm.head_reviewed_at || adm.treatment_plan ? 1 : 0;
        let records = [];
        if (SECTION_FIELDS[s.key]) {
          if (s.table) {
            records = await rows(
              `SELECT * FROM ${s.table} WHERE tenant_id = $1 AND admission_id = $2 ORDER BY created_at DESC LIMIT 20`,
              [tenantId, adm.id]);
          } else if (count) records = [{ id: adm.id, treatment_plan: adm.treatment_plan, created_at: adm.head_reviewed_at }];
        }
        if (s.key === 'birth') {
          const r = await latestBirth(tenantId, adm.id);
          count = r ? 1 : 0;
          records = r ? [{ ...parseData(r.data_json), id: r.id, doctor_name: r.doctor_name, created_at: r.created_at }] : [];
        }
        sections.push({
          key: s.key, title: s.title, who: s.who, voice: !!s.voice, count, drafts: 0,
          ...(SECTION_FIELDS[s.key] ? { fields: publicFields(s.key), records } : {}),
        });
      }

      const drafts = (await rows(
        `SELECT id, section, data_json, raw_text, created_by_name, created_at FROM history_drafts
          WHERE tenant_id = $1 AND admission_id = $2 AND status = 'draft' ORDER BY created_at DESC`,
        [tenantId, adm.id]
      )).map((d) => ({ ...d, data_json: parseData(d.data_json) }));
      for (const s of sections) s.drafts = drafts.filter((d) => d.section === s.key).length;

      const notes = await rows(
        `SELECT id, date, shift, doctor_name, temperature, blood_pressure, pulse, complaints, objective_status,
                treatment_plan, created_at
           FROM daily_notes WHERE tenant_id = $1 AND admission_id = $2 ORDER BY date DESC, created_at DESC LIMIT 100`,
        [tenantId, adm.id]
      );
      res.json({ success: true, admission: adm, sections, checks: publicChecks(), drafts, notes });
    } catch (e) { fail(res, e); }
  });

  // Ovoz (yoki yozilgan matn) -> qoralama
  router.post('/inpatient/admissions/:id/history/:section/voice',
    authMiddleware, checkRole(...ROLES),
    upload ? upload.single('audio') : (_req, _res, next) => next(),
    async (req, res) => {
      try {
        const tenantId = req.user.tenant_id;
        const section = SECTIONS.find((s) => s.key === req.params.section && s.voice);
        if (!section) return res.status(400).json({ success: false, error: "Bu bo'limda ovozli to'ldirish hali yo'q" });
        const adm = await findAdmission(req.params.id, tenantId);
        if (!adm) return res.status(404).json({ success: false, error: 'Yotqizish topilmadi' });
        if (adm.status === 'discharged') return res.status(409).json({ success: false, error: 'Bemor chiqarilgan' });

        const { language, raw_text } = req.body || {};
        // 096 ni qo'lda to'ldirish: tasdiqlangan qiymatlar bilan bo'sh qoralama
        const manual = section.key === 'birth' && req.body?.manual === '1';
        if (!manual && !req.file && !String(raw_text || '').trim()) {
          return res.status(400).json({ success: false, error: 'Audio yoki matn kerak' });
        }
        const { transcribe, executeAgent } = await import('../../ai/orchestrator.js');
        const { saveRecording, markTranscribed, markFailed } = await import('../services/voice-store.js');

        let text = String(raw_text || '').trim();
        let rec = null;
        if (req.file) {
          // AVVAL DISKKA — keyingi qadam yiqilsa ham diktant yo'qolmasin
          rec = await saveRecording(pool, {
            tenantId, userId: req.user.id, source: section.key === 'kundalik' ? 'obhod' : 'scribe', refId: adm.id, patientId: adm.patient_id,
            buffer: req.file.buffer, mime: req.file.mimetype, originalName: req.file.originalname, language,
          });
          const stt = await transcribe(req.file.buffer, req.file.originalname || 'audio.webm', { language });
          const sttError = stt.error || (!String(stt.text || '').trim() && 'EMPTY_TRANSCRIPT');
          if (sttError) {
            await runWithTenantDbContext(tenantId, () => markFailed(pool, rec?.id, sttError));
            return res.status(stt.error ? 502 : 422).json({
              success: false, recording_saved: !!rec,
              error: stt.error || 'Ovoz aniqlanmadi. Mikrofonni tekshirib, qaytadan aytib bering.',
            });
          }
          text = stt.text.trim();
          await runWithTenantDbContext(tenantId, () => markTranscribed(pool, rec?.id, text));
        }

        // Boshqa bo'limlar sarlavha bo'yicha so'zma-so'z taqsimlanadi — model chaqirilmaydi
        let data;
        let aiFailed = false;
        if (section.key === 'kundalik') {
          const run = await executeAgent('obhod-scribe', { text, language }, { tenantId, user: req.user });
          ({ data, aiFailed } = await buildKundalikDraft(text, run));
        } else data = parseSection(section.key, text);

        // 096 bir necha marta to'ldiriladi: yangi diktant oldingi tasdiqlanganning ustiga qo'shiladi
        if (section.key === 'birth') {
          const prev = await runWithTenantDbContext(tenantId, () => latestBirth(tenantId, adm.id));
          const said = Object.fromEntries(Object.entries(data).filter(([, v]) => v));
          data = { ...(prev ? parseData(prev.data_json) : {}), ...said };
        }

        const id = uuidv4();
        // STT/LLM fetch()'laridan keyin tenant konteksti yo'qolishi mumkin
        await runWithTenantDbContext(tenantId, () => pool.query(
          `INSERT INTO history_drafts (id, tenant_id, admission_id, patient_id, section, data_json, raw_text,
                                       created_by, created_by_name)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [id, tenantId, adm.id, adm.patient_id, section.key, JSON.stringify(data), text, req.user.id || null, userName(req)]
        ));
        // Xavfli ko'rsatkich tasdiqlashni kutmasdan ko'rsatiladi (ogohlantirish bazaga tasdiqlashda yoziladi)
        const alerts = section.key === 'kundalik' ? vitalAnomaly.handler(data)?.alerts || [] : [];
        res.json({
          success: true, draft: { id, section: section.key, data_json: data, raw_text: text },
          ai_failed: aiFailed, alerts, recording_saved: req.file ? !!rec : null,
        });
      } catch (e) { fail(res, e); }
    });

  router.post('/inpatient/history-drafts/:draftId/confirm', authMiddleware, checkRole(...ROLES), async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const draft = await one(
        `SELECT d.id, d.admission_id, d.patient_id, d.section, d.data_json, d.raw_text, d.created_at,
                a.status AS admission_status
           FROM history_drafts d JOIN admissions a ON a.id = d.admission_id AND a.tenant_id = d.tenant_id
          WHERE d.id = $1 AND d.tenant_id = $2 AND d.status = 'draft'`,
        [req.params.draftId, tenantId]
      );
      if (!draft) return res.status(404).json({ success: false, error: 'Qoralama topilmadi yoki allaqachon tasdiqlangan' });
      if (draft.admission_status === 'discharged') return res.status(409).json({ success: false, error: 'Bemor chiqarilgan' });

      const original = parseData(draft.data_json);

      // Avval qoralamani band qilamiz: ikki marta bosilsa ikkita yozuv paydo bo'lmasin
      const claim = async (recordId) => (await pool.query(
        `UPDATE history_drafts SET status = 'confirmed', confirmed_by = $1, confirmed_by_name = $2,
                confirmed_at = NOW(), record_id = $3
          WHERE id = $4 AND tenant_id = $5 AND status = 'draft'`,
        [req.user.id || null, userName(req), recordId, draft.id, tenantId]
      )).rowCount;
      const release = () => pool.query(
        `UPDATE history_drafts SET status = 'draft', confirmed_by = NULL, confirmed_by_name = NULL,
                confirmed_at = NULL, record_id = NULL WHERE id = $1 AND tenant_id = $2`,
        [draft.id, tenantId]
      );

      if (draft.section !== 'kundalik') {
        const section = SECTION_FIELDS[draft.section] && draft.section;
        if (!section) return res.status(400).json({ success: false, error: "Noma'lum bo'lim" });
        const data = sanitizeSection(section, { ...original, ...(req.body || {}) });
        const problem = confirmError(section, data);
        if (problem) return res.status(400).json({ success: false, error: problem });
        const recordId = uuidv4();
        if (!await claim(recordId)) return res.status(409).json({ success: false, error: 'Allaqachon tasdiqlangan' });
        try {
          if (section === 'birth') {
            await pool.query('UPDATE history_drafts SET data_json = $1 WHERE id = $2 AND tenant_id = $3',
              [JSON.stringify(data), draft.id, tenantId]);
          } else await writeSectionRecord(pool, section, data, {
            recordId, tenantId, admissionId: draft.admission_id, patientId: draft.patient_id,
            userId: req.user.id || null, userName: userName(req), rawText: draft.raw_text, draftId: draft.id,
          });
        } catch (e) { await release(); throw e; }
        return res.json({ success: true, data: { id: recordId }, alerts: [] });
      }

      const data = draftFields({ ...original, ...(req.body || {}) });
      const vit = validateManualVitals(data);
      if (vit.error) return res.status(400).json({ success: false, error: vit.error });

      const complaints = [composeChecks(data.checks, ['complaint_list']), data.complaints].filter(Boolean).join(' ');
      const objective = [composeChecks(data.checks, OBJECTIVE_KEYS), data.objective_note].filter(Boolean).join(' ');
      if (!complaints && !objective && !data.treatment_plan && VITALS.every((k) => vit.values[k] === null)) {
        return res.status(400).json({ success: false, error: "Qoralama bo'sh — tasdiqlanadigan ma'lumot yo'q" });
      }

      const noteId = uuidv4();
      if (!await claim(noteId)) return res.status(409).json({ success: false, error: 'Allaqachon tasdiqlangan' });

      try {
        await pool.query(
          `INSERT INTO daily_notes (id, tenant_id, admission_id, patient_id, doctor_id, doctor_name, date, shift,
              temperature, blood_pressure, pulse, respiration, saturation,
              complaints, objective_status, treatment_plan, raw_text, data_json)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [noteId, tenantId, draft.admission_id, draft.patient_id, req.user.id || null, userName(req),
            localDate(draft.created_at), shiftNow(new Date(draft.created_at)),
            vit.values.temperature, vit.values.blood_pressure, vit.values.pulse, vit.values.respiration,
            vit.values.saturation, complaints || null, objective || null, data.treatment_plan || null,
            draft.raw_text, JSON.stringify({ ...data, draft_id: draft.id, dictated: original })]
        );
      } catch (e) { await release(); throw e; }

      const alerts = vitalAnomaly.handler(vit.values)?.alerts || [];
      if (alerts.length) {
        saveAlerts(pool, {
          tenantId, patientId: draft.patient_id, admissionId: draft.admission_id,
          sourceKind: 'daily_note', sourceId: noteId, agentName: 'vital-anomaly',
        }, alerts).catch(() => {});
      }
      res.json({ success: true, data: { id: noteId }, alerts });
    } catch (e) { fail(res, e); }
  });

  // Qoralamani bekor qilish (o'chirilmaydi — holati "discarded")
  router.post('/inpatient/history-drafts/:draftId/discard', authMiddleware, checkRole(...ROLES), async (req, res) => {
    try {
      const r = await pool.query(
        `UPDATE history_drafts SET status = 'discarded' WHERE id = $1 AND tenant_id = $2 AND status = 'draft'`,
        [req.params.draftId, req.user.tenant_id]
      );
      if (!r.rowCount) return res.status(404).json({ success: false, error: 'Qoralama topilmadi' });
      res.json({ success: true });
    } catch (e) { fail(res, e); }
  });

  return router;
}
