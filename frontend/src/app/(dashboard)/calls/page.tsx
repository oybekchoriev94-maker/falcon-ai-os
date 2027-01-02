"use client";

// Call-markaz: jiringlayotgan qo'ng'iroq va bemor kartasi, qabulga yozish,
// javobsiz qo'ng'iroqlarga qayta qo'ng'iroq qilish.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bot, CalendarPlus, Check, Loader2, MessageSquareText, Phone, PhoneCall, PhoneIncoming, PhoneMissed, User } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BookDialog } from "./book-dialog";
import { AzizaForm, Transcript } from "./transcript";
import { fmtDuration, fmtPhone, type Call } from "./types";

interface ListResponse {
  calls: Call[];
  stats: { total: number; answered: number; missed: number; booked: number };
}

const CHOICE = { qabul: "Qabulga yozilmoqchi", narx: "Narxni eshitdi", manzil: "Manzilni eshitdi" };
const OUTCOME = {
  answered: { label: "Javob berildi", cls: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" },
  missed: { label: "Javobsiz", cls: "border-rose-500/40 text-rose-700 dark:text-rose-400" },
  aziza: { label: "Aziza javob berdi", cls: "border-violet-500/40 text-violet-700 dark:text-violet-400" },
  info: { label: "Ma'lumot eshitdi", cls: "border-sky-500/40 text-sky-700 dark:text-sky-400" },
};
const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const Caller = ({ call }: { call: Call }) => (
  <span className="font-semibold tabular-nums">{call.phone ? fmtPhone(call.phone) : "Raqam yashirilgan"}</span>
);

export default function CallsPage() {
  const [tab, setTab] = useState<"missed" | "all">("missed");
  const [booking, setBooking] = useState<Call | null>(null);

  const live = useQuery({
    queryKey: ["calls", "live"],
    queryFn: async () => {
      const res = await api.get<{ calls: Call[] }>("/api/calls/live");
      if (!res.success) throw new Error(res.error);
      return res.calls;
    },
    refetchInterval: 3_000,
  });
  const list = useQuery({
    queryKey: ["calls", tab],
    queryFn: async () => {
      const res = await api.get<ListResponse>(`/api/calls?tab=${tab}`);
      if (!res.success) throw new Error(res.error);
      return res;
    },
    refetchInterval: 15_000,
  });
  const stats = list.data?.stats;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <PhoneCall className="size-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Qo&apos;ng&apos;iroqlar</h1>
          <p className="text-xs text-muted-foreground">Kim qo&apos;ng&apos;iroq qilyapti va kimga qayta qo&apos;ng&apos;iroq qilish kerak</p>
        </div>
      </div>

      {live.isError && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Yangi qo&apos;ng&apos;iroqlar ko&apos;rinmayapti: {live.error.message}
        </p>
      )}
      <section aria-live="polite" className="space-y-3">
        {live.data?.map((c) => <LiveCall key={c.id} call={c} onBook={() => setBooking(c)} />)}
        {live.data?.length === 0 && (
          <p className="rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">
            Hozir qo&apos;ng&apos;iroq yo&apos;q
          </p>
        )}
      </section>

      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        <Stat label="Bugun jami" value={stats?.total} />
        <Stat label="Javob berildi" value={stats?.answered} />
        <Stat label="Javobsiz" value={stats?.missed} alert />
        <Stat label="Qabulga yozildi" value={stats?.booked} />
      </div>

      <div className="flex flex-wrap gap-2">
        {([["missed", "Qayta qo'ng'iroq kerak"], ["all", "Oxirgi 7 kun"]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={cn("rounded-lg border px-4 py-2 text-sm font-medium",
              tab === key ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      {list.isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}</div>
      ) : list.isError ? (
        <p role="alert" className="text-sm text-destructive">{list.error.message}</p>
      ) : list.data?.calls.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">
          {tab === "missed" ? "Hamma qo'ng'iroqqa javob berilgan" : "Hali qo'ng'iroq bo'lmagan"}
        </CardContent></Card>
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {list.data?.calls.map((c) => <Row key={c.id} call={c} onBook={() => setBooking(c)} />)}
        </div>
      )}

      {booking && <BookDialog call={booking} onClose={() => setBooking(null)} />}
    </div>
  );
}

function Stat({ label, value, alert }: { label: string; value?: number; alert?: boolean }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5 sm:px-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-xl font-bold tabular-nums", alert && !!value && "text-rose-600 dark:text-rose-400")}>{value ?? "–"}</p>
    </div>
  );
}

function LiveCall({ call, onBook }: { call: Call; onBook: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const talking = !!call.answered_at;
  const state = talking ? `Suhbatda${call.answered_ext ? ` · ${call.answered_ext}` : ""}`
    : call.queued_at ? "Xodimni kutyapti" : call.ai_transcript ? "Aziza gaplashyapti" : "Menyuni eshityapti";

  return (
    <Card className={cn("border-2", talking ? "border-emerald-500/50" : call.queued_at ? "border-amber-500/70" : "border-border")}>
      <CardContent className="flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="min-w-0 basis-full space-y-2 sm:flex-1 sm:basis-0">
          <div className="flex flex-wrap items-center gap-2">
            {talking ? <Phone className="size-5 text-emerald-600" /> : call.ai_transcript && !call.queued_at ? <Bot className="size-5 text-violet-600" /> : <PhoneIncoming className="size-5 text-amber-600" />}
            <span className="text-lg"><Caller call={call} /></span>
            <Badge variant="outline">{state}</Badge>
            <span className="text-sm tabular-nums text-muted-foreground">{fmtDuration(call.answered_at ?? call.started_at, now)}</span>
            {call.choice && <Badge variant="secondary">{CHOICE[call.choice]}</Badge>}
          </div>
          {call.patient ? (
            <p className="flex flex-wrap items-center gap-x-2 text-base font-medium">
              <User className="size-4 text-muted-foreground" />
              {call.patient.name}
              {call.patient.mrn && <span className="text-xs font-normal text-muted-foreground">№ {call.patient.mrn}</span>}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Yangi raqam, bazada kartasi yo&apos;q</p>
          )}
          {!!call.visits?.length && (
            <ul className="space-y-0.5 text-sm text-muted-foreground">
              {call.visits.map((v) => (
                <li key={v.scheduled_at + v.doctor_name}>
                  <span className="tabular-nums">{fmtWhen(v.scheduled_at)}</span> · {v.doctor_name || "Shifokor"}
                  {v.status === "cancelled" ? " · bekor qilingan" : new Date(v.scheduled_at).getTime() > now ? " · kutilmoqda" : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {call.patient && (
            <Link href={`/patients/${call.patient.id}`} target="_blank" className="inline-flex h-9 items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted">
              Kartasi
            </Link>
          )}
          <Button className="h-9" onClick={onBook} disabled={!!call.appointment_id}>
            {call.appointment_id ? <Check className="size-4" /> : <CalendarPlus className="size-4" />}
            {call.appointment_id ? "Yozildi" : "Qabulga yozish"}
          </Button>
        </div>
        {call.ai_transcript && (
          <div className="basis-full space-y-3 border-t pt-3">
            {call.ai_reason === "xavf" && (
              <p role="alert" className="rounded-lg border border-rose-500/50 bg-rose-500/5 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-400">
                Bemor xavfli belgi aytdi. Darhol javob bering.
              </p>
            )}
            <AzizaForm call={call} />
            <Transcript lines={call.ai_transcript} follow />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ call, onBook }: { call: Call; onBook: () => void }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [reading, setReading] = useState(false);
  const pending = call.outcome === "missed" && !call.callback_at;
  const done = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/api/calls/${call.id}/callback`, { note: note.trim() || undefined });
      if (!res.success) throw new Error(res.error);
    },
    onSuccess: () => {
      toast.success("Belgilandi");
      queryClient.invalidateQueries({ queryKey: ["calls"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {pending && <PhoneMissed className="size-4 text-rose-600" />}
            <Caller call={call} />
            {call.patient && <span className="text-sm">{call.patient.name}</span>}
            {(call.attempts ?? 1) > 1 && <Badge variant="destructive">{call.attempts} marta qo&apos;ng&apos;iroq qilgan</Badge>}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">{fmtWhen(call.started_at)}</span>
            {call.answered_at && call.ended_at && <span className="tabular-nums">suhbat {fmtDuration(call.answered_at, new Date(call.ended_at).getTime())}</span>}
            {call.choice && <span>{CHOICE[call.choice]}</span>}
            {call.callback_at && <span>{call.callback_by} · {fmtWhen(call.callback_at)}{call.callback_note ? ` · ${call.callback_note}` : ""}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!!call.ai_transcript?.length && (
            <Button variant="outline" onClick={() => setReading((v) => !v)} aria-expanded={reading}>
              <MessageSquareText className="size-4" /> Suhbat matni
            </Button>
          )}
          {call.appointment_id && <Badge variant="secondary">Qabulga yozildi</Badge>}
          {pending ? (
            <>
              {call.phone && (
                <a href={`tel:${call.phone}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground">
                  <Phone className="size-3.5" /> Qo&apos;ng&apos;iroq qilish
                </a>
              )}
              <Button variant="outline" onClick={onBook}><CalendarPlus className="size-4" /> Yozish</Button>
              <Button variant="outline" onClick={() => setOpen((v) => !v)} aria-expanded={open}><Check className="size-4" /> Gaplashdim</Button>
            </>
          ) : call.outcome && (
            <Badge variant="outline" className={OUTCOME[call.outcome].cls}>{OUTCOME[call.outcome].label}</Badge>
          )}
        </div>
      </div>
      {reading && call.ai_transcript && <Transcript lines={call.ai_transcript} />}
      {open && pending && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); done.mutate(); }}>
          <Input autoFocus aria-label="Izoh" maxLength={500} className="max-w-sm flex-1" value={note}
            onChange={(e) => setNote(e.target.value)} placeholder="Izoh: masalan, ertaga keladi" />
          <Button type="submit" disabled={done.isPending}>
            {done.isPending && <Loader2 className="size-4 animate-spin" />} Ro&apos;yxatdan yopish
          </Button>
        </form>
      )}
    </div>
  );
}
