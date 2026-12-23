// Registratura bemorni qabulga chaqiradi (TV ekrani va ovozli e'lon shu statusga bog'langan)
// yoki qabul tugaganini belgilaydi. Faqat BUGUN kelgan bemorlar.
export async function callAppointment(pool, { tenantId, appointmentId, done = false }) {
  const row = (await pool.query(
    `UPDATE appointments SET status = $3
      WHERE tenant_id = $1 AND id = $2 AND arrived_at IS NOT NULL
        AND scheduled_at::date = CURRENT_DATE
        AND status IN ('scheduled', 'confirmed', 'in_progress')
      RETURNING id, patient_name`,
    [tenantId, appointmentId, done ? 'completed' : 'in_progress']
  )).rows[0];
  if (!row) throw Object.assign(new Error('Bugun kelgan faol bron topilmadi'), { status: 404 });
  // Navbat yozuvi ochiq qolsa, bemor TV'da yana "kutmoqda" bo'lib chiqadi
  if (done) {
    await pool.query(
      `UPDATE patient_queue SET status = 'completed'
        WHERE tenant_id = $1 AND LOWER(TRIM(patient_name)) = LOWER(TRIM($2)) AND status IN ('waiting', 'in_progress')`,
      [tenantId, row.patient_name]
    );
  }
  return row;
}
