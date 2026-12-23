"use client";

// 003-forma "Istoriya": chapda bo'limlar qog'ozdagi tartibda, o'ngda tanlangan bo'lim.
// Ovozdan kelgan matn QORALAMA — shifokor tasdiqlamaguncha kartaga va chop etishga tushmaydi.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Check, Loader2, Mic, Printer, Square, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-store";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Checks = Record<string, string | string[]>;
interface DraftData {
  temperature: number | string | null;
  blood_pressure: string | null;
  pulse: number | string | null;
  respiration: number | string | null;
  saturation: number | string | null;
  complaints: string;
  objective_note: string;
  treatment_plan: string;
  checks: Checks;
}
interface Draft { id: string; section: string; data_json: DraftData; raw_text: string; created_by_name?: string; created_at?: string }
interface FieldDef { key: string; label: string; type: "text" | "choice" | "yesno"; options?: { value: string; label: string }[]; group?: string }
type SectionData = Record<string, string | boolean | null | undefined>;
interface Section {
  key: string; title: string; who: string; voice: boolean; count: number; drafts: number;
  fields?: FieldDef[]; records?: Array<Record<string, unknown>>;
}
interface CheckDef { key: string; label: string; multi: boolean; options: string[] }
interface Note {
  id: string; date: string; shift: string | null; doctor_name: string | null;
  temperature: number | null; blood_pressure: string | null; pulse: number | null;
  complaints: string | null; objective_status: string | null; treatment_plan: string | null;
}
interface HistoryResp {
  admission: { patient_id: string; patient_name: string; medical_record_number: string | null; status: string; diagnosis_initial: string | null };
  sections: Section[];
  checks: CheckDef[];
  drafts: Draft[];
  notes: Note[];
}

const VITAL_FIELDS = [
  { key: "temperature", label: "t°" },
  { key: "blood_pressure", label: "A/D" },
  { key: "pulse", label: "PS" },
  { key: "respiration", label: "Nafas" },
  { key: "saturation", label: "SpO2 %" },
] as const;

export default function HistoryPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const [active, setActive] = useState("kundalik");

  const { data, isLoading, error } = useQuery({
    queryKey: ["history", id],
    queryFn: async () => {
      const res = await api.get<HistoryResp>(`/api/inpatient/admissions/${id}/history`);
      if (!res.success) throw new Error(res.error);
      return res;
    },
  });

  async function printForm(form: "003" | "096") {
    const res = await fetch(`/api/inpatient/admissions/${id}/print/${form}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) { toast.error("PDF olishda xatolik"); return; }
    const url = URL.createObjectURL(await res.blob());
    if (!window.open(url, "_blank")) toast.error("Popup bloklangan — ruxsat bering");
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  if (isLoading) return <Skeleton className="h-64 w-full rounded-lg" />;
  if (error || !data) {
    return <p className="text-sm text-destructive">{error instanceof Error ? error.message : "Istoriya ochilmadi"}</p>;
  }
  const section = data.sections.find((s) => s.key === active) ?? data.sections[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/wards/board" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Palata xaritasi
        </Link>
        <div className="mr-auto">
          <h1 className="text-xl font-semibold tracking-tight">{data.admission.patient_name}</h1>
          <p className="text-xs text-muted-foreground">
            {[data.admission.medical_record_number, data.admission.diagnosis_initial].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button variant="outline" onClick={() => printForm("003")}><Printer className="size-4" /> 003-forma</Button>
        <Button variant="outline" onClick={() => printForm("096")}><Printer className="size-4" /> 096-forma</Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <nav className="space-y-1">
          {data.sections.map((s) => (
            <button key={s.key} type="button" onClick={() => setActive(s.key)}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm",
                s.key === section.key ? "border-primary bg-primary/5" : "border-border/50 hover:bg-accent",
              )}>
              <span>{s.title}</span>
              {s.drafts > 0 ? <Badge className="shrink-0">{s.drafts} qoralama</Badge>
                : s.count > 0 ? <Check className="size-4 shrink-0 text-emerald-600" />
                : <span className="shrink-0 text-xs text-muted-foreground">bo&apos;sh</span>}
            </button>
          ))}
        </nav>

        {section.key === "kundalik" ? (
          <Kundalik admissionId={id} data={data} />
        ) : section.fields ? (
          <FormSection key={section.key} admissionId={id} data={data} section={section} />
        ) : (
          <Card>
            <CardHeader><CardTitle className="text-base">{section.title}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>To&apos;ldiradi: {section.who}</p>
              <p>{section.count > 0 ? "Bu bo'limda yozuv bor — 003-forma chop etishda ko'rinadi." : "Bu bo'lim hali to'ldirilmagan."}</p>
              <Link href={`/patients/${data.admission.patient_id}`} className="text-primary underline">Bemor kartasini ochish</Link>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/** Ovoz yoki yozilgan matn -> serverda qoralama (hamma bo'lim uchun bitta) */
function Dictation({ admissionId, section, button, hint, onDone }: {
  admissionId: string; section: string; button: string; hint?: string; onDone: (alerts: string[]) => void;
}) {
  const [lang, setLang] = useState<"uz" | "ru">("uz");
  const [recording, setRecording] = useState(false);
  const [typed, setTyped] = useState("");
  const mediaRef = useRef<MediaRecorder | null>(null);

  const dictate = useMutation({
    mutationFn: async (audio: Blob | null) => {
      const fd = new FormData();
      if (audio) fd.append("audio", audio, `${section}.webm`);
      else fd.append("raw_text", typed.trim());
      fd.append("language", lang);
      const res = await api.upload<{ ai_failed: boolean; alerts: Array<{ message?: string; title?: string }> }>(
        `/api/inpatient/admissions/${admissionId}/history/${section}/voice`, fd);
      if (!res.success) throw new Error(res.error);
      return res;
    },
    onSuccess: (res) => {
      setTyped("");
      if (res.ai_failed) toast.warning("AI shikoyat va rejani ajrata olmadi — matndan qo'lda yozing");
      else toast.success("Qoralama tayyor — tekshirib tasdiqlang");
      onDone((res.alerts ?? []).map((a) => a.message || a.title || "").filter(Boolean));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function toggleMic() {
    if (recording) { mediaRef.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const blob = new Blob(chunks, { type: "audio/webm" });
        if (blob.size) dictate.mutate(blob);
      };
      rec.start();
      mediaRef.current = rec;
      setRecording(true);
    } catch {
      toast.error("Mikrofonga ruxsat berilmadi");
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(["uz", "ru"] as const).map((l) => (
            <Button key={l} size="sm" variant={lang === l ? "default" : "outline"} disabled={recording || dictate.isPending}
              onClick={() => setLang(l)}>
              {l === "uz" ? "O'zbekcha" : "Ruscha"}
            </Button>
          ))}
          <Button className="ml-auto" variant={recording ? "destructive" : "default"} disabled={dictate.isPending} onClick={toggleMic}>
            {dictate.isPending ? <Loader2 className="size-4 animate-spin" /> : recording ? <Square className="size-4" /> : <Mic className="size-4" />}
            {dictate.isPending ? "Tahlil qilinmoqda..." : recording ? "To'xtatish" : button}
          </Button>
        </div>
        <Textarea rows={2} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Yoki matn yozing" />
        {typed.trim() && (
          <Button size="sm" variant="outline" disabled={dictate.isPending} onClick={() => dictate.mutate(null)}>Matndan qoralama</Button>
        )}
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function useDraftActions(draftId: string, onDone: () => void) {
  const confirm = useMutation({
    mutationFn: async (body: unknown) => {
      const res = await api.post(`/api/inpatient/history-drafts/${draftId}/confirm`, body);
      if (!res.success) throw new Error(res.error);
    },
    onSuccess: () => { toast.success("Tasdiqlandi va kartaga yozildi"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const discard = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/api/inpatient/history-drafts/${draftId}/discard`, {});
      if (!res.success) throw new Error(res.error);
    },
    onSuccess: onDone,
    onError: (e: Error) => toast.error(e.message),
  });
  return { confirm, discard };
}

function display(field: FieldDef, value: unknown) {
  if (field.type === "yesno") return value === true ? "Ha" : value === false ? "Yo'q" : "";
  if (field.type === "choice") return field.options?.find((o) => o.value === value)?.label ?? "";
  return typeof value === "string" ? value : "";
}

function FormSection({ admissionId, data, section }: { admissionId: string; data: HistoryResp; section: Section }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["history", admissionId] });
  const fields = section.fields ?? [];
  const drafts = data.drafts.filter((d) => d.section === section.key);
  const manual = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append("manual", "1");
      const res = await api.upload(`/api/inpatient/admissions/${admissionId}/history/${section.key}/voice`, fd);
      if (!res.success) throw new Error(res.error);
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      {section.key === "birth" && data.admission.status !== "discharged" && !drafts.length && (
        <Button variant="outline" disabled={manual.isPending} onClick={() => manual.mutate()}>Qo&apos;lda to&apos;ldirish</Button>
      )}
      {data.admission.status !== "discharged" && (
        <Dictation admissionId={admissionId} section={section.key} button="Aytib yozdirish" onDone={refresh}
          hint={section.key === "epi"
            ? "Har savolni alohida ayting: «sayohatga bormagan», «qon quyilmagan». Aytilmagani javobsiz qoladi."
            : `Bo'lim nomini aytib boshlang: ${fields.filter((f) => f.type === "text").slice(0, 4).map((f) => `«${f.label}»`).join(", ")}.`} />
      )}

      {drafts.map((d) => (
        <SectionDraft key={d.id} draft={d} fields={fields} onDone={refresh} />
      ))}

      <Card>
        <CardHeader><CardTitle className="text-base">Tasdiqlangan yozuvlar</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!section.records?.length ? (
            <p className="text-sm text-muted-foreground">Hozircha yozuv yo&apos;q</p>
          ) : section.records.map((r) => {
            // Ginekologik ko'rik ustunlari yo'q jadvalda ob'ektiv ko'rik matni ichida keladi
            const rows = fields.map((f) => [f.label, display(f, r[f.key])]).filter(([, v]) => v);
            return (
              <div key={String(r.id)} className="space-y-1 rounded-lg border border-border/50 p-3 text-sm">
                <p className="text-xs text-muted-foreground">
                  {r.created_at ? new Date(String(r.created_at)).toLocaleString("uz-UZ") : ""}
                  {r.doctor_name ? ` · ${String(r.doctor_name)}` : ""}
                </p>
                {rows.map(([label, value]) => <p key={label}><span className="font-medium">{label}:</span> {value}</p>)}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

function SectionDraft({ draft, fields, onDone }: { draft: Draft; fields: FieldDef[]; onDone: () => void }) {
  const [form, setForm] = useState<SectionData>(draft.data_json as unknown as SectionData);
  const { confirm, discard } = useDraftActions(draft.id, onDone);
  const set = (key: string, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));
  const chip = (on: boolean) => cn("rounded-full border px-3 py-1 text-xs",
    on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground");

  return (
    <Card className="border-amber-500/40">
      <CardHeader><CardTitle className="text-base">Qoralama — tasdiqlanmagan</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="rounded-md bg-muted p-3 text-sm">{draft.raw_text}</p>
        {form.unassigned ? (
          <p className="rounded-md border border-amber-500/40 p-3 text-sm">
            Maydonga tushmagan matn: {String(form.unassigned)}
          </p>
        ) : null}
        {fields.map((f, i) => (
          <div key={f.key} className="space-y-1">
            {f.group && f.group !== fields[i - 1]?.group && <p className="pt-2 text-sm font-semibold">{f.group}</p>}
            <Label className="text-xs">
              {f.label}
              {f.type === "yesno" && form[f.key] === null && <span className="ml-2 text-amber-600">so&apos;ralmagan</span>}
            </Label>
            {f.type === "text" ? (
              <Textarea rows={2} value={String(form[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)} />
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {(f.type === "yesno"
                  ? [{ value: true, label: "Ha" }, { value: false, label: "Yo'q" }]
                  : f.options ?? []
                ).map((o) => (
                  <button key={String(o.value)} type="button" aria-pressed={form[f.key] === o.value}
                    onClick={() => set(f.key, o.value)} className={chip(form[f.key] === o.value)}>
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        <div className="flex gap-2">
          <Button disabled={confirm.isPending} onClick={() => confirm.mutate(form)}><Check className="size-4" /> Tasdiqlash</Button>
          <Button variant="outline" disabled={discard.isPending} onClick={() => discard.mutate()}><Trash2 className="size-4" /> Bekor qilish</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Kundalik({ admissionId, data }: { admissionId: string; data: HistoryResp }) {
  const qc = useQueryClient();
  const [alerts, setAlerts] = useState<string[]>([]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["history", admissionId] });

  const discharged = data.admission.status === "discharged";
  const drafts = data.drafts.filter((d) => d.section === "kundalik");

  return (
    <div className="space-y-4">
      {!discharged && (
        <Dictation admissionId={admissionId} section="kundalik" button="Obhodni aytish"
          hint="Ruscha diktantda shablon belgilari qo'lda qo'yiladi."
          onDone={(next) => { setAlerts(next); refresh(); }} />
      )}

      {alerts.length > 0 && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm">
          {alerts.map((a) => <p key={a}>{a}</p>)}
        </div>
      )}

      {drafts.map((d) => <DraftForm key={d.id} draft={d} checks={data.checks} onDone={refresh} />)}

      <Card>
        <CardHeader><CardTitle className="text-base">Tasdiqlangan yozuvlar</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {data.notes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Hozircha yozuv yo&apos;q</p>
          ) : data.notes.map((n) => (
            <div key={n.id} className="space-y-1 rounded-lg border border-border/50 p-3 text-sm">
              <p className="text-xs text-muted-foreground">
                {new Date(n.date).toLocaleDateString("uz-UZ")} · {n.shift} · {n.doctor_name || "—"}
              </p>
              <p className="font-medium">
                {[n.temperature != null && `t° ${n.temperature}`, n.blood_pressure && `A/D ${n.blood_pressure}`, n.pulse != null && `PS ${n.pulse}`]
                  .filter(Boolean).join(" · ")}
              </p>
              {n.complaints && <p>Shikoyat: {n.complaints}</p>}
              {n.objective_status && <p>Ko&apos;rik: {n.objective_status}</p>}
              {n.treatment_plan && <p>Reja: {n.treatment_plan}</p>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function DraftForm({ draft, checks, onDone }: { draft: Draft; checks: CheckDef[]; onDone: () => void }) {
  const [form, setForm] = useState<DraftData>(draft.data_json);

  function toggle(def: CheckDef, option: string) {
    setForm((f) => {
      const current = ([] as string[]).concat(f.checks[def.key] ?? []);
      const has = current.includes(option);
      const next = def.multi
        ? (has ? current.filter((x) => x !== option) : [...current, option])
        : (has ? [] : [option]);
      const rest = { ...f.checks };
      if (next.length) rest[def.key] = def.multi ? next : next[0];
      else delete rest[def.key];
      return { ...f, checks: rest };
    });
  }

  const { confirm, discard } = useDraftActions(draft.id, onDone);

  return (
    <Card className="border-amber-500/40">
      <CardHeader>
        <CardTitle className="text-base">
          Qoralama — tasdiqlanmagan
          {draft.created_by_name && <span className="ml-2 text-xs font-normal text-muted-foreground">{draft.created_by_name}</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-md bg-muted p-3 text-sm">{draft.raw_text}</p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {VITAL_FIELDS.map((v) => (
            <div key={v.key}>
              <Label className="text-xs">{v.label}</Label>
              <Input value={form[v.key] ?? ""} onChange={(e) => setForm({ ...form, [v.key]: e.target.value })} />
            </div>
          ))}
        </div>

        {checks.map((def) => (
          <div key={def.key} className="space-y-1">
            <Label className="text-xs">{def.label}</Label>
            <div className="flex flex-wrap gap-1.5">
              {def.options.map((option) => {
                const on = ([] as string[]).concat(form.checks[def.key] ?? []).includes(option);
                return (
                  <button key={option} type="button" aria-pressed={on} onClick={() => toggle(def, option)}
                    className={cn("rounded-full border px-3 py-1 text-xs",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground")}>
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {([["complaints", "Shikoyat (shablondan tashqari)"], ["objective_note", "Ko'rikka qo'shimcha"], ["treatment_plan", "Davolash rejasi"]] as const)
          .map(([key, label]) => (
            <div key={key}>
              <Label className="text-xs">{label}</Label>
              <Textarea rows={2} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </div>
          ))}

        <div className="flex gap-2">
          <Button disabled={confirm.isPending} onClick={() => confirm.mutate(form)}><Check className="size-4" /> Tasdiqlash</Button>
          <Button variant="outline" disabled={discard.isPending} onClick={() => discard.mutate()}><Trash2 className="size-4" /> Bekor qilish</Button>
        </div>
      </CardContent>
    </Card>
  );
}
