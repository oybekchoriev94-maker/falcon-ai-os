// Tasdiqlangan qoralamani 003 jadvallariga yozish (bo'lim bo'yicha).

const n = (v) => (v === '' || v === undefined ? null : v);

const insert = (pool, table, columns) => {
  const keys = Object.keys(columns);
  return pool.query(
    `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
    keys.map((k) => columns[k])
  );
};

/**
 * @param ctx {recordId, tenantId, admissionId, patientId, userId, userName, rawText, draftId}
 * @param data sanitizeSection natijasi
 */
export async function writeSectionRecord(pool, section, data, ctx) {
  const base = {
    id: ctx.recordId, tenant_id: ctx.tenantId, admission_id: ctx.admissionId, patient_id: ctx.patientId,
    doctor_id: ctx.userId, doctor_name: ctx.userName, raw_text: ctx.rawText,
  };
  const dataJson = JSON.stringify({ ...data, draft_id: ctx.draftId });

  if (section === 'intake') {
    return insert(pool, 'patient_intake_examinations', {
      ...base, data_json: dataJson,
      brought_by: n(data.brought_by), complaint_pain: n(data.complaint_pain),
      complaint_pain_location: n(data.complaint_pain_location),
      complaint_pain_character: n(data.complaint_pain_character),
      complaint_pain_onset: n(data.complaint_pain_onset), complaint_other: n(data.complaint_other),
      anamnesis_morbi: n(data.anamnesis_morbi), anamnesis_vitae: n(data.anamnesis_vitae),
      status_praesens: n(data.status_praesens), status_localis: n(data.status_localis),
      preliminary_diagnosis: n(data.preliminary_diagnosis),
    });
  }
  if (section === 'epi') {
    // Barcha ha/yo'q savollar javoblangani tasdiqlashdan oldin tekshirilgan
    return insert(pool, 'patient_epi_anamnesis', {
      ...base, data_json: dataJson,
      infection_contact: data.infection_contact, infection_contact_details: n(data.infection_contact_details),
      travel_last_month: data.travel_last_month, travel_details: n(data.travel_details),
      past_infections: n(data.past_infections),
      had_hospitalization: data.had_hospitalization, had_transfusion: data.had_transfusion,
      had_surgery_6mo: data.had_surgery_6mo, hospitalization_details: n(data.hospitalization_details),
      parenteral_procedures: data.parenteral_procedures, parenteral_details: n(data.parenteral_details),
      cosmetic_services: data.cosmetic_services, cosmetic_details: n(data.cosmetic_details),
      epi_diagnosis: n(data.epi_diagnosis), management_plan: n(data.management_plan),
    });
  }
  if (section === 'doctor_exam') {
    // Jadvalda ginekologik ko'rik ustunlari yo'q — sarlavhasi bilan ob'ektiv ko'rikka qo'shiladi
    const objective = [
      data.objective_status,
      data.status_genitalis && `Status genitalis: ${data.status_genitalis}`,
      data.speculum && `Ko'zguda: ${data.speculum}`,
      data.vaginal_exam && `PV: ${data.vaginal_exam}`,
    ].filter(Boolean).join(' ');
    return insert(pool, 'clinical_diagnoses', {
      ...base,
      complaints: n(data.complaints), anamnesis: n(data.anamnesis), objective_status: n(objective),
      clinical_diagnosis: n(data.clinical_diagnosis), diagnosis_basis: n(data.diagnosis_basis),
      preop_epicrisis: n(data.preop_epicrisis), planned_operation: n(data.planned_operation),
      anesthesia_plan: n(data.anesthesia_plan),
    });
  }
  if (section === 'head_review') {
    // head_reviewed_by doctors(id) ga bog'langan: shifokor bo'lmagan foydalanuvchida bo'sh qoladi
    return pool.query(
      `UPDATE admissions SET treatment_plan = $1,
              head_reviewed_by = (SELECT id FROM doctors WHERE id = $2 AND tenant_id = $4),
              head_reviewed_at = CURRENT_TIMESTAMP
        WHERE id = $3 AND tenant_id = $4`,
      [data.treatment_plan, ctx.userId, ctx.admissionId, ctx.tenantId]
    );
  }
  throw new Error(`Noma'lum bo'lim: ${section}`);
}
