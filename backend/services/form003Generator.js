// ============================================================
// FALCON AI OS — 003-forma A4 chop etish (barcha bo'limlar).
// Yotqizishning to'liq statsionar kartasini PDF qilib yig'adi.
// ============================================================
import fs from 'node:fs';
import PDFDocument from 'pdfkit';

const MARGIN = 40;
// Helvetica kirill va "№" ni buzadi — tizimdagi TTF kerak (imijda: apk font-dejavu)
const FONT_PAIRS = [
  ['/usr/share/fonts/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf'],
  ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
  ['C:/Windows/Fonts/arial.ttf', 'C:/Windows/Fonts/arialbd.ttf'],
];
export const [FONT_REG, FONT_BOLD] = FONT_PAIRS.find((pair) => pair.every((f) => fs.existsSync(f)))
  || ['Helvetica', 'Helvetica-Bold'];

function ln(doc, y, thick = 0.5) {
  doc.moveTo(MARGIN, y).lineTo(doc.page.width - MARGIN, y).lineWidth(thick).stroke();
  return y + 4;
}
function heading(doc, y, text) {
  if (y > doc.page.height - 100) { doc.addPage(); y = MARGIN; }
  doc.font(FONT_BOLD).fontSize(11).fillColor('#000').text(text, MARGIN, y);
  y = doc.y + 2;
  return ln(doc, y, 1);
}
function label(doc, y, k, v) {
  if (v == null || v === '') return y;
  if (y > doc.page.height - 80) { doc.addPage(); y = MARGIN; }
  doc.font(FONT_BOLD).fontSize(9).text(`${k}: `, MARGIN, y, { continued: true });
  doc.font(FONT_REG).text(String(v));
  return doc.y + 2;
}
function para(doc, y, text) {
  if (!text) return y;
  if (y > doc.page.height - 80) { doc.addPage(); y = MARGIN; }
  doc.font(FONT_REG).fontSize(9).text(String(text), MARGIN, y, { width: doc.page.width - 2 * MARGIN });
  return doc.y + 4;
}
function tinyPara(doc, y, text) {
  if (!text) return y;
  if (y > doc.page.height - 60) { doc.addPage(); y = MARGIN; }
  doc.font(FONT_REG).fontSize(8).fillColor('#333').text(String(text), MARGIN, y, { width: doc.page.width - 2 * MARGIN });
  doc.fillColor('#000');
  return doc.y + 2;
}
function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function fmtDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function fmtSum(n) {
  if (n == null) return '0';
  return new Intl.NumberFormat('uz-UZ').format(Number(n));
}

/**
 * Yotqizish bo'yicha 003-forma PDF yig'adi.
 * Kirish: { tenant, patient, admission, intakes[], epis[], daily_notes[],
 *          prescriptions[], executions[], labs[], services[], consents[],
 *          contracts[], acts[], discharge }
 */
export async function generateForm003Pdf(payload) {
  return new Promise((resolve, reject) => {
    try {
      const {
        tenant = {}, patient = {}, admission = {},
        intakes = [], epis = [], daily_notes = [],
        clinical_diagnoses = [], operation_protocols = [], case_extracts = [],
        prescriptions = [], executions = [], labs = [],
        services = [], consents = [], contracts = [], acts = [], discharge = null,
      } = payload;

      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
        info: {
          Title: `003-forma — ${patient.first_name || ''} ${patient.last_name || ''}`,
          Author: tenant.name || 'Falcon AI OS',
        },
      });

      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ── SAHIFA 1: MUQOVA ──
      doc.font(FONT_BOLD).fontSize(14).text(
        (tenant.legal_name || tenant.name || 'Klinika').toUpperCase(),
        { align: 'center' }
      );
      doc.moveDown(0.3);
      doc.font(FONT_REG).fontSize(9).text(tenant.legal_address || '', { align: 'center' });
      doc.moveDown(0.5);
      doc.font(FONT_BOLD).fontSize(13).text('BEMORNING TIBBIY KARTASI', { align: 'center' });
      doc.font(FONT_REG).fontSize(10).text(
        `№ ${patient.medical_record_number || '—'}`,
        { align: 'center' }
      );
      doc.moveDown(1);

      let y = doc.y;
      y = ln(doc, y, 1);
      y = heading(doc, y, '1. Bemor');
      y = label(doc, y, 'F.I.O',
        [patient.last_name, patient.first_name, patient.middle_name].filter(Boolean).join(' '));
      y = label(doc, y, "Tug'ilgan sana", fmtDate(patient.birth_date));
      y = label(doc, y, 'Jinsi', patient.gender);
      y = label(doc, y, 'Telefon', patient.phone);
      y = label(doc, y, 'Manzil', [patient.region, patient.district, patient.address].filter(Boolean).join(', '));
      y = label(doc, y, 'Passport', patient.passport_number);
      y = label(doc, y, 'MRN', patient.medical_record_number);
      y = label(doc, y, 'Qon guruhi', patient.blood_group ? `${patient.blood_group} ${patient.rh_factor || ''}` : null);
      y = label(doc, y, 'Allergiya', patient.allergies);
      y = label(doc, y, 'Kasbi', patient.occupation);
      y = label(doc, y, 'Ish joyi', patient.workplace);
      y = label(doc, y, 'Nogironlik', patient.disability_group);
      if (patient.emergency_contact_name) {
        y = label(doc, y, 'Yaqin qarindosh',
          `${patient.emergency_contact_name} (${patient.emergency_contact_relation || ''}) ${patient.emergency_contact_phone || ''}`);
      }

      y = heading(doc, y, '2. Yotqizish');
      y = label(doc, y, 'Yotqizilgan', fmtDateTime(admission.admission_date));
      y = label(doc, y, 'Chiqarilgan', admission.discharge_date ? fmtDateTime(admission.discharge_date) : '—');
      y = label(doc, y, 'Bo\'lim / palata', [admission.ward_name, admission.bed_number].filter(Boolean).join(' · '));
      y = label(doc, y, 'Yotqizish turi', admission.admission_type);
      y = label(doc, y, 'Boshlang\'ich tashxis', admission.diagnosis_initial);
      y = label(doc, y, 'Davolovchi shifokor', admission.attending_doctor_name);
      y = label(doc, y, 'Parhez stoli', admission.diet_number ? `№ ${admission.diet_number}` : null);

      // ── ANTROPOMETRIYA VA KIRISH HOLATI (rasm sahifa 1 muqovadan) ──
      const anthro = [];
      if (admission.height_cm != null) anthro.push(`Bo'yi: ${admission.height_cm} sm`);
      if (admission.weight_kg != null) anthro.push(`Vazni: ${admission.weight_kg} kg`);
      if (admission.temperature_on_admission != null) anthro.push(`Kirish paytida t°: ${admission.temperature_on_admission}`);
      if (anthro.length > 0) y = para(doc, y, anthro.join('  ·  '));

      const transportMap = { own: "O'zi yura oladi", wheelchair: 'Aravachada', stretcher: 'Zambilda' };
      if (admission.transport_type) {
        y = label(doc, y, 'Olib yurish', transportMap[admission.transport_type] || admission.transport_type);
      }
      if (admission.transport_details) y = label(doc, y, 'Transport', admission.transport_details);
      if (admission.urgent_admission) y = label(doc, y, 'Shoshilinch', 'HA');
      if (admission.referring_clinic) y = label(doc, y, 'Yo\'llagan klinika', admission.referring_clinic);
      if (admission.referral_diagnosis) y = label(doc, y, 'Yo\'llanma tashxisi', admission.referral_diagnosis);
      if (admission.time_since_onset) y = label(doc, y, 'Kasallik boshlanganidan', admission.time_since_onset);
      if (admission.treatment_plan) y = para(doc, y, `Davolash rejasi: ${admission.treatment_plan}`);
      if (admission.head_reviewed_at) {
        y = label(doc, y, 'Bo\'lim mudiri tasdiqlagan', fmtDateTime(admission.head_reviewed_at));
      }

      // ── BIRLAMCHI KO'RIK ──
      if (intakes.length > 0) {
        y = heading(doc, y, '3. Birlamchi qabul ko\'rigi');
        for (const it of intakes) {
          y = label(doc, y, 'Sana', fmtDateTime(it.examined_at));
          y = label(doc, y, 'Shifokor', it.doctor_name);
          y = label(doc, y, 'Keltirilishi', { ozi_kelgan: "O'zi kelgan", ttyo: 'Tez tibbiy yordam', boshqa_dpm: 'Boshqa muassasadan' }[it.brought_by] || it.brought_by);
          if (it.complaint_pain) y = para(doc, y, `Shikoyat: ${it.complaint_pain}`);
          if (it.complaint_pain_location) y = para(doc, y, `Og'riq joylashuvi: ${it.complaint_pain_location}`);
          if (it.complaint_pain_character) y = para(doc, y, `Og'riq xususiyati: ${it.complaint_pain_character}`);
          if (it.complaint_pain_onset) y = para(doc, y, `Xuruj boshlanishi: ${it.complaint_pain_onset}`);
          if (it.complaint_other) y = para(doc, y, `Boshqa shikoyatlar: ${it.complaint_other}`);
          if (it.anamnesis_morbi) y = para(doc, y, `Anamnez morbi: ${it.anamnesis_morbi}`);
          if (it.anamnesis_vitae) y = para(doc, y, `Anamnez vitae: ${it.anamnesis_vitae}`);
          if (it.status_praesens) y = para(doc, y, `Status praesens: ${it.status_praesens}`);
          if (it.status_localis) y = para(doc, y, `Status localis: ${it.status_localis}`);
          if (it.preliminary_diagnosis) y = label(doc, y, 'Taxminiy tashxis', it.preliminary_diagnosis);
          y += 4;
        }
      }

      // ── EPI-ANAMNEZ ──
      if (epis.length > 0) {
        y = heading(doc, y, '4. Epi-anamnez (SanPIN)');
        for (const ep of epis) {
          y = label(doc, y, 'Sana', fmtDateTime(ep.collected_at));
          const flags = [];
          if (ep.infection_contact) flags.push('kontakt');
          if (ep.travel_last_month) flags.push('sayohat');
          if (ep.had_transfusion) flags.push('gemotransfuziya');
          if (ep.had_surgery_6mo) flags.push('6oy jarrohlik');
          if (ep.parenteral_procedures) flags.push('parenteral');
          if (ep.cosmetic_services) flags.push('maishiy xizmat');
          if (ep.had_hospitalization) flags.push('kasalxonada davolangan');
          y = label(doc, y, 'Risklar', flags.length ? flags.join(', ') : 'aniqlanmadi');
          for (const [name, value] of [['Kontakt', ep.infection_contact_details], ['Safar', ep.travel_details],
            ["O'tkazgan kasalliklar", ep.past_infections], ['Davolanish', ep.hospitalization_details],
            ['Parenteral', ep.parenteral_details], ['Maishiy xizmat', ep.cosmetic_details]]) {
            y = label(doc, y, name, value);
          }
          if (ep.epi_diagnosis) y = label(doc, y, 'Tashxis', ep.epi_diagnosis);
          if (ep.management_plan) y = label(doc, y, 'Reja', ep.management_plan);
          y += 4;
        }
      }

      // ── KLINIK TASHXIS ASOSI VA OPERATSIYA OLDI EPIKRIZI ──
      if (clinical_diagnoses.length > 0) {
        y = heading(doc, y, '4a. Klinik tashxis asosi va operatsiya oldi epikrizi');
        for (const cd of clinical_diagnoses) {
          if (y > doc.page.height - 80) { doc.addPage(); y = MARGIN; }
          const header = `${fmtDate(cd.created_at)} — Shifokor: ${cd.doctor_name || 'Shifokor'}`;
          doc.font(FONT_BOLD).fontSize(9).text(header, MARGIN, y);
          y = doc.y + 2;
          if (cd.complaints) y = tinyPara(doc, y, `Shikoyat: ${cd.complaints}`);
          if (cd.anamnesis) y = tinyPara(doc, y, `Anamnez: ${cd.anamnesis}`);
          if (cd.objective_status) y = tinyPara(doc, y, `Ob'ektiv ko'rik: ${cd.objective_status}`);
          if (cd.clinical_diagnosis) y = label(doc, y, 'Klinik tashxis', cd.clinical_diagnosis);
          if (cd.diagnosis_basis) y = tinyPara(doc, y, `Tashxis asosi: ${cd.diagnosis_basis}`);
          if (cd.preop_epicrisis) y = tinyPara(doc, y, `Operatsiya oldi epikrizi: ${cd.preop_epicrisis}`);
          if (cd.planned_operation) y = label(doc, y, 'Rejalashtirilgan operatsiya', cd.planned_operation);
          if (cd.anesthesia_plan) y = label(doc, y, 'Anesteziya rejasi', cd.anesthesia_plan);
          y += 4;
        }
      }

      // ── JARROHLIK VA TUG'RUQ BAYONNOMASI ──
      if (operation_protocols.length > 0) {
        y = heading(doc, y, '4b. Jarrohlik va tug\'ruq bayonnomasi');
        for (const op of operation_protocols) {
          if (y > doc.page.height - 80) { doc.addPage(); y = MARGIN; }
          const title = `${op.surgery_name} (${fmtDateTime(op.start_time)} - ${fmtDateTime(op.end_time)})`;
          doc.font(FONT_BOLD).fontSize(9).text(title, MARGIN, y);
          y = doc.y + 2;
          const brigada = [];
          if (op.surgeon_name) brigada.push(`Jarroh: ${op.surgeon_name}`);
          if (op.assistant_name) brigada.push(`Assistent: ${op.assistant_name}`);
          if (op.anesthesiologist_name) brigada.push(`Anesteziolog: ${op.anesthesiologist_name}`);
          if (op.scrub_nurse_name) brigada.push(`Operatsion hamshira: ${op.scrub_nurse_name}`);
          if (brigada.length > 0) y = tinyPara(doc, y, brigada.join('  ·  '));
          if (op.anesthesia_type) y = label(doc, y, 'Narkoz', op.anesthesia_type);
          if (op.preoperative_diagnosis) y = label(doc, y, 'Operatsiyadan oldingi tashxis', op.preoperative_diagnosis);
          if (op.postoperative_diagnosis) y = label(doc, y, 'Operatsiyadan keyingi tashxis', op.postoperative_diagnosis);
          if (op.blood_loss_ml != null) y = label(doc, y, 'Qon yo\'qotish', `${op.blood_loss_ml} ml`);
          if (op.transfusion_details) y = label(doc, y, 'Gemotransfuziya', op.transfusion_details);
          if (op.operation_description) y = tinyPara(doc, y, `Jarrohlik bayoni: ${op.operation_description}`);
          if (op.drainage) y = label(doc, y, 'Drenaj', op.drainage);
          if (op.complications) y = label(doc, y, 'Asorati', op.complications);
          if (op.histology_sample) y = label(doc, y, 'Gistologik tekshiruv', 'Gistologiyaga yuborildi');

          const baby = [];
          if (op.newborn_gender) baby.push(`Jinsi: ${op.newborn_gender}`);
          if (op.newborn_weight_gr) baby.push(`Vazni: ${op.newborn_weight_gr} gr`);
          if (op.newborn_height_cm) baby.push(`Bo'yi: ${op.newborn_height_cm} sm`);
          if (op.apgar_score) baby.push(`Apgar: ${op.apgar_score}`);
          if (baby.length > 0) {
            y = label(doc, y, 'Chaqaloq ma\'lumotlari', baby.join('  ·  '));
          }
          if (op.placenta_status) y = label(doc, y, 'Yo\'ldosh holati', op.placenta_status);
          y += 4;
        }
      }

      // ── OBHOD JURNALI ──
      if (daily_notes.length > 0) {
        y = heading(doc, y, '5. Kundalik (obhod)');
        for (const n of daily_notes) {
          if (y > doc.page.height - 80) { doc.addPage(); y = MARGIN; }
          const header = `${fmtDate(n.date)} ${n.shift || ''} — ${n.doctor_name || ''}`;
          doc.font(FONT_BOLD).fontSize(9).text(header, MARGIN, y);
          y = doc.y;
          const vitals = [];
          if (n.temperature != null) vitals.push(`t° ${n.temperature}`);
          if (n.blood_pressure) vitals.push(`A/D ${n.blood_pressure}`);
          if (n.pulse != null) vitals.push(`PS ${n.pulse}`);
          if (n.saturation != null) vitals.push(`SpO2 ${n.saturation}%`);
          if (vitals.length > 0) y = para(doc, y, vitals.join('  ·  '));
          // Ilgari ob'ektiv ko'rik umuman chop etilmasdi, AI xulosasi esa qolgan hammasini almashtirardi
          if (n.complaints) y = tinyPara(doc, y, `Shikoyat: ${n.complaints}`);
          if (n.objective_status) y = tinyPara(doc, y, `Ko'rik: ${n.objective_status}`);
          if (n.treatment_plan) y = tinyPara(doc, y, `Reja: ${n.treatment_plan}`);
          if (!n.complaints && !n.objective_status && !n.treatment_plan && n.ai_summary) y = tinyPara(doc, y, n.ai_summary);
          y += 4;
        }
      }

      // ── DORILAR ──
      if (prescriptions.length > 0) {
        y = heading(doc, y, '6. Buyurilgan dori-vositalari');
        for (const p of prescriptions) {
          const line = `${p.medicine_name}  ·  ${p.dosage || ''}  ·  ${p.route || ''}  ·  ${p.frequency || ''}`;
          y = para(doc, y, line);
          const ex = executions.filter((e) => e.prescription_id === p.id);
          if (ex.length > 0) {
            y = tinyPara(doc, y, `Bajarilishlar: ${ex.length} marta`);
          }
        }
      }

      // ── LABORATORIYA ──
      if (labs.length > 0) {
        y = heading(doc, y, '7. Laborator tekshiruvlar');
        for (const lb of labs) {
          const line = `${lb.test_type}  ${lb.test_name ? '· ' + lb.test_name : ''}  — ${lb.status}`;
          y = label(doc, y, fmtDate(lb.ordered_at), line);
          if (lb.result_conclusion) y = tinyPara(doc, y, lb.result_conclusion);
        }
      }

      // ── XIZMATLAR ──
      if (services.length > 0) {
        y = heading(doc, y, '8. Ko\'rsatilgan xizmatlar');
        let totalSum = 0;
        for (const s of services) {
          const sum = Number(s.total) || (Number(s.quantity || 1) * Number(s.price || 0));
          totalSum += sum;
          y = para(doc, y, `${fmtDate(s.date)}  ${s.service_name}  ×${s.quantity || 1}  =  ${fmtSum(sum)} so'm`);
        }
        y = label(doc, y, 'Jami', `${fmtSum(totalSum)} so'm`);
      }

      // ── ROZILIKLAR ──
      if (consents.length > 0) {
        y = heading(doc, y, '9. Bemor roziligi');
        for (const c of consents) {
          y = label(doc, y, fmtDateTime(c.signed_at), c.title || c.kind);
        }
      }

      // ── SHARTNOMA VA AKT ──
      if (contracts.length > 0 || acts.length > 0) {
        y = heading(doc, y, '10. Shartnoma va akt');
        for (const ct of contracts) {
          y = label(doc, y, `Shartnoma ${ct.contract_number}`,
            `${fmtDate(ct.contract_date)} — jami ${fmtSum(ct.total_amount)} so'm`);
        }
        for (const a of acts) {
          y = label(doc, y, `Akt ${a.act_number}`,
            `${fmtDate(a.act_date)} — jami ${fmtSum(a.total_amount)} · to'landi ${fmtSum(a.paid_amount)}`);
        }
      }

      // ── CHIQARISH EPIKRIZI ──
      if (discharge) {
        y = heading(doc, y, '11. Chiqarish epikrizi');
        y = label(doc, y, 'Chiqarilgan', fmtDateTime(discharge.discharge_date));
        y = label(doc, y, 'Turi', discharge.discharge_type);
        if (discharge.diagnosis_final) y = para(doc, y, `Yakuniy tashxis: ${discharge.diagnosis_final}`);
        if (discharge.icd10_code) y = label(doc, y, 'MKB-10', discharge.icd10_code);
        if (discharge.recommendations) y = para(doc, y, `Tavsiyalar: ${discharge.recommendations}`);
        if (discharge.follow_up_date) y = label(doc, y, 'Qayta ko\'rik', fmtDate(discharge.follow_up_date));
        if (discharge.epicrisis_text) y = para(doc, y, discharge.epicrisis_text);
        if (discharge.auto_generated) {
          doc.font(FONT_REG).fontSize(7).fillColor('#666')
            .text('(AI yordamida tuzilgan, shifokor tomonidan tahrir qilingan)', MARGIN, y);
          doc.fillColor('#000');
          y = doc.y + 2;
        }
        // O'limdan keyingi xulosa (agar bo'lsa)
        if (discharge.death_summary) {
          y = heading(doc, y, '11a. O\'limdan keyingi yakuniy xulosa');
          y = para(doc, y, discharge.death_summary);
          if (discharge.sent_to_polyclinic_at) {
            y = label(doc, y, 'Poliklinikaga yuborilgan', fmtDateTime(discharge.sent_to_polyclinic_at));
            if (discharge.polyclinic_ref) y = label(doc, y, 'Yuborish raqami', discharge.polyclinic_ref);
          } else {
            doc.font(FONT_REG).fontSize(8).fillColor('#c00')
              .text('⚠ Poliklinikaga hali elektron yuborilmagan (JSHSHIR bo\'yicha yuborish shart)', MARGIN, y);
            doc.fillColor('#000');
            y = doc.y + 4;
          }
        }
      }

      // ── KASALLIK TARIXIDAN KO'CHIRMA (027-FORMA VY PISKA) ──
      if (case_extracts.length > 0) {
        y = heading(doc, y, '11b. Kasallik tarixidan ko\'chirma (027-forma Vypiska)');
        for (const ce of case_extracts) {
          if (y > doc.page.height - 80) { doc.addPage(); y = MARGIN; }
          const header = `${fmtDate(ce.created_at)} — Shifokor: ${ce.doctor_name || 'Shifokor'}`;
          doc.font(FONT_BOLD).fontSize(9).text(header, MARGIN, y);
          y = doc.y + 2;
          if (ce.admission_complaints) y = tinyPara(doc, y, `Qabuldagi shikoyat: ${ce.admission_complaints}`);
          if (ce.anamnesis_summary) y = tinyPara(doc, y, `Anamnez qisqacha: ${ce.anamnesis_summary}`);
          if (ce.examinations_summary) y = tinyPara(doc, y, `Tekshiruvlar: ${ce.examinations_summary}`);
          if (ce.treatment_summary) y = tinyPara(doc, y, `O'tkazilgan davo: ${ce.treatment_summary}`);
          if (ce.surgery_summary) y = tinyPara(doc, y, `Operatsiya: ${ce.surgery_summary}`);
          if (ce.final_diagnosis) y = label(doc, y, 'Yakuniy klinik tashxis', ce.final_diagnosis);
          if (ce.complications) y = label(doc, y, 'Asoratlari', ce.complications);
          if (ce.condition_at_discharge) y = label(doc, y, 'Chiqarilishdagi holat', ce.condition_at_discharge);
          if (ce.recommendations) y = tinyPara(doc, y, `Tavsiyalar: ${ce.recommendations}`);
          y += 4;
        }
      }

      // Imzolar
      if (y > doc.page.height - 140) { doc.addPage(); y = MARGIN; }
      y = heading(doc, y, 'Imzolar');
      const imzo = (t) => {
        doc.font(FONT_REG).fontSize(9).text(`${t}: ______________________________`, MARGIN, y);
        y = doc.y + 8;
      };
      imzo('Davolovchi shifokor');
      imzo("Bo'lim mudiri");
      imzo('Bosh shifokor muovini');

      doc.end();
    } catch (e) { reject(e); }
  });
}
