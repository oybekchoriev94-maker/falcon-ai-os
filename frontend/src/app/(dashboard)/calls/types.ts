export interface Call {
  id: string;
  phone: string | null;
  choice: "qabul" | "narx" | "manzil" | null;
  answered_ext: string | null;
  outcome: "answered" | "missed" | "info" | null;
  started_at: string;
  queued_at: string | null;
  answered_at: string | null;
  ended_at: string | null;
  callback_at: string | null;
  callback_by: string | null;
  callback_note: string | null;
  appointment_id: string | null;
  attempts?: number;
  patient: { id: string; name: string; birth_date: string | null; mrn: string | null } | null;
  visits?: { scheduled_at: string; doctor_name: string | null; status: string }[];
}

/** +998901234567 -> +998 90 123 45 67 */
export function fmtPhone(p: string) {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(p);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : p;
}

/** 75 soniya -> 1:15 */
export function fmtDuration(fromIso: string, to: number) {
  const s = Math.max(0, Math.floor((to - new Date(fromIso).getTime()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
