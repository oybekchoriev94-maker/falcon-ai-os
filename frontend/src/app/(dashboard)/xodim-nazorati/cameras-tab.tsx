"use client";

// ============================================================
// Kameralar — Vision Edge nazorat paneli (rahbar uchun)
//
// Manba: GET /api/v1/workers/cameras. Kamera shaxsni TANIMAYDI:
// faqat "zonada odam bor edi" dalili. Qaror rahbarda.
// ============================================================

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  Activity, AlertTriangle, Camera, CircleCheck, Eye, EyeOff, MapPin, Radio, ServerCrash, Video, WifiOff, X,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

type Health = "ok" | "no_signal" | "unknown" | "disabled";
type Severity = "info" | "warning" | "critical";
type RuleType = "after_hours" | "restricted" | "presence_required";

interface CameraRow {
  camera_id: string;
  display_name: string;
  zone_id: string;
  channel: number;
  enabled: boolean;
  viewable: boolean;
  health: Health;
  last_frame_at: string | null;
  events: number;
  last_event_at: string | null;
}

interface ZoneRow {
  zone_id: string;
  cameras: number;
  cameras_enabled: number;
  events: number;
  last_event_at: string | null;
  rules: { rule_type: RuleType; allowed_start: string | null; allowed_end: string | null; severity: Severity }[];
  hourly: { hour: string; count: number }[];
}

interface RecentEvent {
  camera_id: string;
  zone_id: string;
  event_type: string;
  confidence: number;
  occurred_at: string;
}

interface OverviewAlert {
  zone_id: string;
  rule_type: RuleType;
  severity: Severity;
  occurred_at: string;
  camera_id: string | null;
}

interface Overview {
  hours: number;
  generated_at: string;
  node: {
    node_id: string;
    status: string;
    software_version: string | null;
    last_seen_at: string | null;
    online: boolean;
  } | null;
  summary: {
    cameras_total: number;
    cameras_enabled: number;
    cameras_ok: number;
    cameras_no_signal: number;
    cameras_unknown: number;
    events: number;
    alerts: number;
  };
  cameras: CameraRow[];
  zones: ZoneRow[];
  recent: RecentEvent[];
  alerts: OverviewAlert[];
}

const ZONE_LABEL: Record<string, string> = {
  yolak: "Yo'lak",
  oshxona: "Oshxona",
  hovli: "Hovli",
  kirish: "Kirish koridori",
  "kirish-tashqi": "Kirish zinapoyasi (tashqari)",
  kocha: "Bino yoni (tashqari)",
  kutish: "Kutish zali",
  qabulxona: "Qabulxona",
  xona: "Xona (uskuna/mebel)",
  ofis: "Ish xonasi",
  palata: "Palatalar",
  protsedura: "Protsedura xonalari",
};

const RULE_LABEL: Record<RuleType, string> = {
  after_hours: "Ish vaqtidan tashqari",
  restricted: "Cheklangan",
  presence_required: "Majburiy ishtirok",
};

const SEVERITY_CLS: Record<Severity, string> = {
  info: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  critical: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
};

const HEALTH_CFG: Record<Health, { label: string; cls: string }> = {
  ok: { label: "Ishlayapti", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  no_signal: { label: "Signal yo'q", cls: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400" },
  unknown: { label: "Noma'lum", cls: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  disabled: { label: "O'chirilgan", cls: "border-muted-foreground/30 bg-muted text-muted-foreground" },
};

const zoneName = (id: string) => ZONE_LABEL[id] ?? id;

function fmtTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" });
}

/** "5 daqiqa oldin" — `ref` server vaqti (render ichida Date.now() ishlatilmaydi) */
function ago(iso: string | null, ref: string) {
  if (!iso) return "hech qachon";
  const min = Math.max(0, Math.round((new Date(ref).getTime() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return "hozir";
  if (min < 60) return `${min} daqiqa oldin`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} soat oldin`;
  return `${Math.floor(h / 24)} kun oldin`;
}

function Stat({ icon: Icon, label, value, sub, tone }: {
  icon: React.ElementType; label: string; value: string; sub?: string;
  tone?: "good" | "bad" | "warn";
}) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-4">
        <Icon className={cn(
          "mt-0.5 size-5 shrink-0",
          tone === "good" ? "text-emerald-500" : tone === "bad" ? "text-red-500"
            : tone === "warn" ? "text-amber-500" : "text-muted-foreground"
        )} />
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-lg font-semibold leading-tight">{value}</div>
          {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
        </div>
      </CardContent>
    </Card>
  );
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";
const LIVE_REFRESH_MS = 4000;
// Ko'p kamera bir vaqtda ochilganda DVR ni ortiqcha yuklamaslik uchun sekinroq
const LIVE_REFRESH_SLOW_MS = 10000;
const SLOW_AFTER = 6;
const MAX_WALL = 18;
// "Asosiy joylar": kutish zali, kirish koridori/zinapoyasi, qabulxona
const PRESET_ZONES = ["kutish", "kirish", "kirish-tashqi", "qabulxona"];

function readAuth(): { token: string | null; tenant: string | null } {
  try {
    const parsed = JSON.parse(localStorage.getItem("auth-storage") || "{}");
    return { token: parsed?.state?.token ?? null, tenant: parsed?.state?.tenant_id ?? null };
  } catch {
    return { token: null, tenant: null };
  }
}

/**
 * Jonli kadr: har 4 soniyada DVRdan bitta JPEG (so'rov bo'yicha, saqlanmaydi).
 * Rasm Authorization sarlavhasi bilan olinadi (<img src> token yubora olmaydi).
 */
function LiveTile({ cam, refreshMs, onClose }: { cam: CameraRow; refreshMs: number; onClose: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: string | null = null;

    const load = async () => {
      if (document.visibilityState !== "visible") {
        timer = setTimeout(load, 1500); // yashirin tabda DVR ni bezovta qilmaymiz
        return;
      }
      try {
        const { token, tenant } = readAuth();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (tenant) headers["x-tenant-id"] = tenant;
        const res = await fetch(
          `${API_BASE}/api/v1/workers/cameras/${encodeURIComponent(cam.camera_id)}/snapshot`,
          { headers, cache: "no-store" },
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body?.error || `HTTP ${res.status}`);
        }
        const url = URL.createObjectURL(await res.blob());
        if (stopped) { URL.revokeObjectURL(url); return; }
        if (current) URL.revokeObjectURL(current);
        current = url;
        setSrc(url);
        setError(null);
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : "Kadr olinmadi");
      } finally {
        if (!stopped) timer = setTimeout(load, refreshMs);
      }
    };
    load();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (current) URL.revokeObjectURL(current);
    };
  }, [cam.camera_id, refreshMs]);

  return (
    <div className="overflow-hidden rounded-lg border bg-black">
      <div className="flex items-center gap-2 bg-card px-3 py-1.5 text-xs">
        <span className="relative flex size-2">
          <span className={cn(
            "absolute inline-flex size-full rounded-full opacity-75",
            error ? "bg-red-500" : "animate-ping bg-emerald-500"
          )} />
          <span className={cn("relative inline-flex size-2 rounded-full", error ? "bg-red-500" : "bg-emerald-500")} />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">
          {zoneName(cam.zone_id)} <span className="font-normal text-muted-foreground">· {cam.camera_id}</span>
        </span>
        <Button variant="ghost" size="icon" className="size-6" onClick={onClose} aria-label="Yopish">
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="relative aspect-[4/3] w-full">
        {src && (
          // eslint-disable-next-line @next/next/no-img-element -- blob URL, next/image kerak emas
          <img src={src} alt={`${cam.display_name} — jonli kadr`} className="size-full object-contain" />
        )}
        {!src && !error && <Skeleton className="absolute inset-0 rounded-none" />}
        {error && (
          <div className="absolute inset-x-0 bottom-0 bg-red-950/80 px-3 py-1.5 text-xs text-red-200">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

function HourlyBars({ data }: { data: { hour: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex h-8 items-end gap-px" aria-hidden>
      {data.map((d) => (
        <div
          key={d.hour}
          title={`${fmtTime(d.hour)} — ${d.count} ta`}
          className={cn("flex-1 rounded-sm", d.count ? "bg-primary/70" : "bg-muted")}
          style={{ height: `${d.count ? Math.max(12, (d.count / max) * 100) : 6}%` }}
        />
      ))}
    </div>
  );
}

export function CamerasTab() {
  const [hours, setHours] = useState("24");
  const [wall, setWall] = useState<string[]>([]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["workers-cameras", hours],
    queryFn: async () => {
      const res = await api.get<Overview>(`/api/v1/workers/cameras?hours=${hours}`);
      if (!res.success) throw new Error(res.error);
      return res as unknown as Overview & { success: true };
    },
    refetchInterval: 30_000,
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-16 text-center">
          <ServerCrash className="mx-auto size-10 text-red-500/60" />
          <p className="mt-3 text-sm text-muted-foreground">Kamera ma&apos;lumotini olib bo&apos;lmadi</p>
        </CardContent>
      </Card>
    );
  }

  const { node, summary, cameras, zones, recent, alerts, generated_at: ref } = data;

  if (!node) {
    return (
      <Card>
        <CardContent className="py-16 text-center">
          <WifiOff className="mx-auto size-10 text-amber-500/60" />
          <p className="mt-3 text-sm font-medium">Vision Edge hali ulanmagan</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Klinika serverida Edge klienti ishga tushirilgach, kameralar shu yerda ko&apos;rinadi.
          </p>
        </CardContent>
      </Card>
    );
  }

  const camsProblem = summary.cameras_no_signal > 0;
  const viewable = cameras.filter((c) => c.viewable);
  const wallCams = wall
    .map((id) => viewable.find((c) => c.camera_id === id))
    .filter((c): c is CameraRow => Boolean(c));
  const toggleWall = (id: string) =>
    setWall((w) => (w.includes(id) ? w.filter((x) => x !== id) : w.length >= MAX_WALL ? w : [...w, id]));
  const refreshMs = wallCams.length > SLOW_AFTER ? LIVE_REFRESH_SLOW_MS : LIVE_REFRESH_MS;
  const allWall = () => setWall(viewable.slice(0, MAX_WALL).map((c) => c.camera_id));
  const presetWall = () =>
    setWall(viewable.filter((c) => PRESET_ZONES.includes(c.zone_id)).slice(0, MAX_WALL).map((c) => c.camera_id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Kamera shaxsni tanimaydi — faqat zonada odam borligini ko&apos;rsatadi. Qaror rahbarda.
        </p>
        <Select value={hours} onValueChange={(v) => { if (v !== null) setHours(v); }}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="6">Oxirgi 6 soat</SelectItem>
            <SelectItem value="24">Oxirgi 24 soat</SelectItem>
            <SelectItem value="72">Oxirgi 3 kun</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          icon={node.online ? Radio : WifiOff}
          label="Edge tugun"
          value={node.online ? "Online" : "Offline"}
          sub={`Oxirgi aloqa: ${ago(node.last_seen_at, ref)}`}
          tone={node.online ? "good" : "bad"}
        />
        <Stat
          icon={Camera}
          label="Kameralar"
          value={`${summary.cameras_ok} / ${summary.cameras_enabled} ishlayapti`}
          sub={camsProblem ? `${summary.cameras_no_signal} ta signalsiz` : summary.cameras_unknown ? `${summary.cameras_unknown} ta holati noma'lum` : undefined}
          tone={camsProblem ? "bad" : summary.cameras_unknown ? "warn" : "good"}
        />
        <Stat icon={Activity} label="Hodisalar" value={String(summary.events)} sub={`Oxirgi ${data.hours} soatda`} />
        <Stat
          icon={AlertTriangle}
          label="Signallar"
          value={String(summary.alerts)}
          sub={summary.alerts ? "Qoida buzilishi dalili" : "Qoida buzilmagan"}
          tone={summary.alerts ? "warn" : "good"}
        />
      </div>

      {!node.online && (
        <Card className="border-red-500/30">
          <CardContent className="flex items-center gap-3 p-4 text-sm">
            <WifiOff className="size-5 shrink-0 text-red-500" />
            Edge tugun {ago(node.last_seen_at, ref)} aloqada bo&apos;lgan. Kamera holatlari noma&apos;lum;
            klinika serverida <code className="rounded bg-muted px-1">falcon-edge-oqtosh</code> xizmatini tekshiring.
          </CardContent>
        </Card>
      )}

      {/* Jonli ko'rinish */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Video className="size-4" /> Jonli ko&apos;rinish
            <span className="text-xs font-normal text-muted-foreground">
              (har {refreshMs / 1000} soniyada yangilanadi · saqlanmaydi · har ko&apos;rish auditga yoziladi)
            </span>
          </h2>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={presetWall} disabled={!node.online}>
              Asosiy joylar
            </Button>
            <Button size="sm" variant="outline" onClick={allWall} disabled={!node.online}>
              Hammasi ({viewable.length})
            </Button>
            {wall.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setWall([])}>Tozalash</Button>
            )}
          </div>
        </div>
        {wallCams.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              <Eye className="mx-auto mb-2 size-8 opacity-50" />
              Kamerani tanlang: pastdagi ro&apos;yxatda &laquo;Ko&apos;rish&raquo; tugmasini bosing yoki
              &laquo;Asosiy joylar&raquo; ni bosing (kutish zali, kirish, qabulxona). Barcha kameralarni ko&apos;rish uchun &laquo;Hammasi&raquo;.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {wallCams.map((c) => (
              <LiveTile key={c.camera_id} cam={c} refreshMs={refreshMs} onClose={() => toggleWall(c.camera_id)} />
            ))}
          </div>
        )}
      </section>

      {/* Zonalar */}
      <section className="space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <MapPin className="size-4" /> Zonalar
        </h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {zones.map((z) => (
            <Card key={z.zone_id}>
              <CardContent className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{zoneName(z.zone_id)}</div>
                    <div className="text-xs text-muted-foreground">
                      {z.cameras_enabled}/{z.cameras} kamera · oxirgi: {ago(z.last_event_at, ref)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-semibold leading-none">{z.events}</div>
                    <div className="text-[10px] text-muted-foreground">hodisa</div>
                  </div>
                </div>
                <HourlyBars data={z.hourly} />
                <div className="flex flex-wrap gap-1">
                  {z.cameras_enabled === 0 && z.cameras > 0 && (
                    <Badge variant="outline" className="gap-1 text-[10px]">
                      <EyeOff className="size-3" /> Maxfiylik: kuzatilmaydi
                    </Badge>
                  )}
                  {z.rules.length === 0 && z.cameras_enabled > 0 && (
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">Qoida yo&apos;q</Badge>
                  )}
                  {z.rules.map((r, i) => (
                    <Badge key={i} variant="outline" className={cn("text-[10px]", SEVERITY_CLS[r.severity])}>
                      {RULE_LABEL[r.rule_type]}
                      {r.allowed_start && r.allowed_end ? ` ${r.allowed_start}–${r.allowed_end}` : ""}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Signallar */}
      <section className="space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <AlertTriangle className="size-4" /> Signallar
        </h2>
        <Card>
          <CardContent className="p-0">
            {!alerts.length ? (
              <div className="py-8 text-center">
                <CircleCheck className="mx-auto size-8 text-emerald-500/60" />
                <p className="mt-2 text-sm text-muted-foreground">
                  Signal yo&apos;q. Signal chiqishi uchun &laquo;Zona qoidalari&raquo; bo&apos;limida qoida bo&apos;lishi kerak.
                </p>
              </div>
            ) : (
              <div className="divide-y">
                {alerts.map((a, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <AlertTriangle className={cn(
                      "size-4 shrink-0",
                      a.severity === "critical" ? "text-red-500" : a.severity === "warning" ? "text-amber-500" : "text-blue-500"
                    )} />
                    <div className="min-w-0 flex-1 text-sm">
                      <span className="font-medium">{zoneName(a.zone_id)}</span> — {RULE_LABEL[a.rule_type]}
                      <div className="text-xs text-muted-foreground">
                        {fmtTime(a.occurred_at)}{a.camera_id && ` · ${a.camera_id}`}
                      </div>
                    </div>
                    <Badge variant="outline" className={cn("text-xs", SEVERITY_CLS[a.severity])}>
                      {a.severity === "critical" ? "Jiddiy" : a.severity === "warning" ? "Ogohlantirish" : "Ma'lumot"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Kameralar */}
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Camera className="size-4" /> Kameralar ({cameras.length})
          </h2>
          <Card>
            <CardContent className="max-h-[28rem] divide-y overflow-y-auto p-0">
              {cameras.map((c) => (
                <div key={c.camera_id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.display_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {zoneName(c.zone_id)} · {c.events} hodisa · oxirgi: {ago(c.last_event_at, ref)}
                    </div>
                  </div>
                  {c.viewable && (
                    <Button
                      size="sm"
                      variant={wall.includes(c.camera_id) ? "secondary" : "outline"}
                      className="h-7 shrink-0 gap-1 px-2 text-xs"
                      onClick={() => toggleWall(c.camera_id)}
                      disabled={!wall.includes(c.camera_id) && wall.length >= MAX_WALL}
                    >
                      <Eye className="size-3.5" /> {wall.includes(c.camera_id) ? "Yopish" : "Ko'rish"}
                    </Button>
                  )}
                  <Badge variant="outline" className={cn("shrink-0 text-xs", HEALTH_CFG[c.health].cls)}>
                    {HEALTH_CFG[c.health].label}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        {/* So'nggi hodisalar */}
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Activity className="size-4" /> So&apos;nggi hodisalar
          </h2>
          <Card>
            <CardContent className="max-h-[28rem] divide-y overflow-y-auto p-0">
              {!recent.length ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Bu oynada hodisa yo&apos;q</p>
              ) : recent.map((e, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-12 shrink-0 tabular-nums text-muted-foreground">{fmtTime(e.occurred_at)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    Odam aniqlandi — {zoneName(e.zone_id)}
                    <span className="text-xs text-muted-foreground"> · {e.camera_id}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{Math.round(e.confidence * 100)}%</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
