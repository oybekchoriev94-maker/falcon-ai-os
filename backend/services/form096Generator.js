// ============================================================
// 096 — Tug'ruq tibbiy kartasi, A4 PDF.
// Bo'sh maydon chiziq bo'lib chiqadi: bo'sh blankni chop etib qo'lda to'ldirish ham mumkin.
// ============================================================
import PDFDocument from 'pdfkit';
import { FONT_REG, FONT_BOLD } from './form003Generator.js';
import { FORM096_GROUPS } from '../../ai/protocols/form096-fields.js';

const MARGIN = 40;
const BLANK = '______________________________';
const date = (v) => (v ? new Date(v).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' }) : BLANK);

export function generateForm096Pdf({ tenant = {}, patient = {}, admission = {}, data = {}, confirmedBy = '' }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const center = { align: 'center' };
    doc.font(FONT_REG).fontSize(9).text("O'zbekiston Respublikasi Sog'liqni saqlash vazirligi", center);
    doc.font(FONT_BOLD).fontSize(12).text(tenant.legal_name || tenant.name || 'Klinika', center);
    const address = tenant.legal_address || tenant.address;
    if (address) doc.font(FONT_REG).fontSize(9).text(address, center);
    doc.moveDown(0.5);
    doc.font(FONT_BOLD).fontSize(13).text(`TUG'RUQ TIBBIY KARTASI № ${patient.medical_record_number || '______'}`, center);
    doc.font(FONT_REG).fontSize(8).text('096-shakl', center);
    doc.moveDown(0.8);

    const row = (label, value) => {
      doc.font(FONT_BOLD).fontSize(9).text(`${label}: `, MARGIN, doc.y, { continued: true });
      doc.font(FONT_REG).text(String(value || BLANK));
    };
    row('F.I.O.', [patient.last_name, patient.first_name, patient.middle_name].filter(Boolean).join(' '));
    row("Tug'ilgan sana", patient.birth_date && date(patient.birth_date));
    row('Doimiy yashash joyi', patient.address);
    row('Qabul qilingan sana', date(admission.admission_date || admission.created_at));

    for (const [group, items] of FORM096_GROUPS) {
      doc.moveDown(0.6);
      if (doc.y > doc.page.height - 90) doc.addPage();
      doc.font(FONT_BOLD).fontSize(10).text(group.toUpperCase(), MARGIN, doc.y);
      for (const [key, label] of items) row(label, data[key]);
    }

    doc.moveDown(1.5);
    row('Shifokor imzosi', confirmedBy ? `______________  ${confirmedBy}` : '');
    row('Doya imzosi', '');
    doc.end();
  });
}
