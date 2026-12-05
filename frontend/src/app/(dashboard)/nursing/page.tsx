"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { Activity, AlertTriangle, BedDouble, CheckCircle2, ClipboardPlus, HeartPulse, Pill, Search, Thermometer } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface PatientRow {
  admission_id: string;
  patient_id: string;
  patient_name: string;
  admission_date: string;
  diagnosis_initial: string | null;
  diet_number: string | null;
  attending_doctor_name: string | null;
  ward_name: string | null;
  bed_number: string | null;
  vital_recorded_at: string | null;
  temperature: number | null;
  blood_pressure: string | null;
  pulse: number | null;
  respiration: number | null;
  saturation: number | null;
  active_medicines: number;
  medicines_given_today: number;
  unresolved_alerts: number;
}

const emptyObservation = { temperature: "", blood_pressure: "", pulse: "", respiration: "", saturation: "", notes: "" };

export default function NursingPage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PatientRow | null>(null);
  const [form, setForm] = useState(emptyObservation);

  const { data, isLoading } = useQuery({
    queryKey: ["nursing-board"],
    queryFn: async () => {
      const res = await api.get<{ patients: PatientRow[] }>("/api/inpatient/nursing-board");
      if (!res.success) throw new Error(res.error);
      return res.patients || [];
    },
    refetchInterval: 30_000,
  });

  const patients = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return data || [];
    return (data || []).filter((p) => [p.patient_name, p.ward_name, p.bed_number]
      .some((v) => String(v || "").toLowerCase().includes(needle)));
  }, [data, query]);

  const totals = useMemo(() => ({
    patients: (data || []).length,
    alerts: (data || []).reduce((sum, p) => sum + Number(p.unresolved_alerts || 0), 0),
    medicines: (data || []).reduce((sum, p) => sum + Number(p.active_medicines || 0), 0),
  }), [data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Bemor tanlanmagan");
      const hour = new Date().getHours();
      const shift = hour < 8 ? "tun" : hour < 16 ? "kunduz" : "kechqurun";
      const res = await api.post(`/api/inpatient/admissions/${selected.admission_id}/nursing-observations`, { ...form, shift });
      if (!res.success) throw new Error(res.error);
      return res;
    },
    onSuccess: () => {
      toast.success("Kuzatuv saqlandi");
      setSelected(null); setForm(emptyObservation);
      qc.invalidateQueries({ queryKey: ["nursing-board"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Statsionar</p>
          <h1 className="text-2xl font-semibold tracking-tight">Hamshira ish paneli</h1>
          <p className="mt-1 text-sm text-muted-foreground">Aktiv bemorlar, vital belgilar va dori ijrosi bir ekranda.</p>
        </div>
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 pl-9" placeholder="Bemor, palata yoki koyka..." aria-label="Bemor qidirish" />
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Summary icon={<BedDouble className="size-5" />} label="Aktiv bemorlar" value={totals.patients} />
        <Summary icon={<Pill className="size-5" />} label="Faol tayinlovlar" value={totals.medicines} />
        <Summary icon={<AlertTriangle className="size-5" />} label="Ochiq ogohlantirishlar" value={totals.alerts} danger={totals.alerts > 0} />
      </div>

      {isLoading ? (
        <div className="grid gap-3 lg:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-56 rounded-xl" />)}</div>
      ) : patients.length === 0 ? (
        <Card><CardContent className="py-14 text-center text-sm text-muted-foreground">Mos aktiv bemor topilmadi.</CardContent></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {patients.map((p) => <PatientCard key={p.admission_id} patient={p} onObserve={() => { setSelected(p); setForm(emptyObservation); }} />)}
        </div>
      )}

      <ObservationDialog patient={selected} form={form} setForm={setForm} onClose={() => setSelected(null)} onSave={() => save.mutate()} saving={save.isPending} />
    </div>
  );
}

function Summary({ icon, label, value, danger = false }: { icon: React.ReactNode; label: string; value: number; danger?: boolean }) {
  return <Card className={danger ? "border-destructive/40 bg-destructive/5" : "border-border/60"}><CardContent className="flex min-h-24 items-center gap-3 p-4"><div className={danger ? "text-destructive" : "text-primary"}>{icon}</div><div><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-semibold tabular-nums">{value}</p></div></CardContent></Card>;
}

function PatientCard({ patient: p, onObserve }: { patient: PatientRow; onObserve: () => void }) {
  const stale = !p.vital_recorded_at || Date.now() - new Date(p.vital_recorded_at).getTime() > 8 * 60 * 60 * 1000;
  return <Card className={p.unresolved_alerts > 0 ? "border-destructive/40" : "border-border/60"}>
    <CardContent className="space-y-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate font-semibold">{p.patient_name}</p><p className="text-sm text-muted-foreground">{p.ward_name || "Palata belgilanmagan"} · koyka {p.bed_number || "—"}</p></div>
        {p.unresolved_alerts > 0 ? <Badge variant="destructive"><AlertTriangle className="size-3" /> {p.unresolved_alerts} alert</Badge> : <Badge variant="outline"><CheckCircle2 className="size-3" /> Barqaror</Badge>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Vital icon={<Thermometer className="size-4" />} label="Harorat" value={p.temperature != null ? `${p.temperature}°` : "—"} />
        <Vital icon={<HeartPulse className="size-4" />} label="Puls" value={p.pulse ?? "—"} />
        <Vital icon={<Activity className="size-4" />} label="Bosim" value={p.blood_pressure || "—"} />
        <Vital icon={<Activity className="size-4" />} label="SpO₂" value={p.saturation != null ? `${p.saturation}%` : "—"} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span>{p.active_medicines} tayinlov · bugun {p.medicines_given_today} marta berilgan</span>
        <span className={stale ? "font-medium text-amber-600 dark:text-amber-400" : ""}>{stale ? "Vital yangilanishi kerak" : "Vital yangilangan"}</span>
      </div>
      <Button className="h-11 w-full" onClick={onObserve}><ClipboardPlus className="size-4" /> Vital va kuzatuv kiritish</Button>
    </CardContent>
  </Card>;
}

function Vital({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return <div className="rounded-lg bg-muted/50 p-2.5"><div className="flex items-center gap-1 text-muted-foreground">{icon}<span className="text-xs">{label}</span></div><p className="mt-1 font-semibold tabular-nums">{value}</p></div>;
}

function ObservationDialog({ patient, form, setForm, onClose, onSave, saving }: { patient: PatientRow | null; form: typeof emptyObservation; setForm: (v: typeof emptyObservation) => void; onClose: () => void; onSave: () => void; saving: boolean }) {
  const field = (key: keyof typeof emptyObservation, value: string) => setForm({ ...form, [key]: value });
  return <Dialog open={!!patient} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle>Hamshira kuzatuvi</DialogTitle><DialogDescription>{patient?.patient_name} · {patient?.ward_name} / {patient?.bed_number}-koyka</DialogDescription></DialogHeader>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <Field label="Harorat °C"><Input inputMode="decimal" value={form.temperature} onChange={(e) => field("temperature", e.target.value)} placeholder="36.6" /></Field>
      <Field label="Qon bosimi"><Input inputMode="numeric" value={form.blood_pressure} onChange={(e) => field("blood_pressure", e.target.value)} placeholder="120/80" /></Field>
      <Field label="Puls"><Input inputMode="numeric" value={form.pulse} onChange={(e) => field("pulse", e.target.value)} placeholder="72" /></Field>
      <Field label="Nafas"><Input inputMode="numeric" value={form.respiration} onChange={(e) => field("respiration", e.target.value)} placeholder="18" /></Field>
      <Field label="Saturatsiya %"><Input inputMode="numeric" value={form.saturation} onChange={(e) => field("saturation", e.target.value)} placeholder="98" /></Field>
    </div>
    <Field label="Parvarish izohi"><Textarea value={form.notes} onChange={(e) => field("notes", e.target.value)} rows={3} placeholder="Bemor holati, bajarilgan parvarish..." /></Field>
    <DialogFooter><Button variant="outline" className="h-11" onClick={onClose}>Bekor qilish</Button><Button className="h-11" onClick={onSave} disabled={saving}>{saving ? "Saqlanmoqda..." : "Kuzatuvni saqlash"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
