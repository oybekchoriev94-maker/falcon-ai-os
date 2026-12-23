"use client";

// Ovozli qabul — bemor gapiradi, server takliflar qaytaradi, bemor BOSIB
// tanlaydi. Qabul bu yerda yozilmaydi: oqim odatdagidek davom etadi.

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square, X } from "lucide-react";
import { kioskApi, fmtSum, KioskApiError } from "@/lib/kiosk-client";
import { HEAD } from "./ui";
import { deptLabel } from "./booking-flow";

export interface VoiceOption {
  service: { id: string; name: string; category: string; specialty: string | null; price: number; duration_min: number; is_consultation: boolean };
  doctor: { id: string; name: string; specialty: string } | null;
}
export interface VoiceResult {
  text: string;
  options: VoiceOption[];
  date: string | null;
  time: string | null;
}

const MAX_MS = 8000;

const TEXT = {
  uz: {
    start: "Ovoz bilan aytish",
    hint: "Masalan: «ertaga urologga» yoki «qorin UZI»",
    stop: "Gapirib bo'ldim",
    busy: "Tushunyapman…",
    heard: "Eshitdim",
    none: "Mos xizmat topilmadi. Pastdan tanlang yoki qayta ayting.",
    noMic: "Mikrofon ishlamayapti. Pastdan tanlang.",
    fail: "Ovozni tanib bo'lmadi. Pastdan tanlang.",
  },
  ru: {
    start: "Сказать голосом",
    hint: "Например: «завтра к урологу» или «УЗИ живота»",
    stop: "Готово",
    busy: "Распознаю…",
    heard: "Услышано",
    none: "Ничего не найдено. Выберите ниже или повторите.",
    noMic: "Микрофон не работает. Выберите ниже.",
    fail: "Не удалось распознать. Выберите ниже.",
  },
};

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export function VoiceBooking({
  lang,
  onPick,
}: {
  lang: "uz" | "ru";
  onPick: (o: VoiceOption, r: VoiceResult) => void;
}) {
  const t = TEXT[lang];
  const [state, setState] = useState<"idle" | "recording" | "busy">("idle");
  const [result, setResult] = useState<VoiceResult | null>(null);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const opening = useRef(false);

  // Ekrandan chiqilsa mikrofon yopiladi va yozuv yuborilmaydi.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      const rec = recorder.current;
      if (rec && rec.state !== "inactive") rec.stop();
      rec?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const send = async (blob: Blob) => {
    setState("busy");
    try {
      const r = await kioskApi.post<VoiceResult>("/api/kiosk/voice-booking", {
        audio_base64: await toDataUrl(blob),
        language: lang,
      });
      if (alive.current) setResult(r);
    } catch (e) {
      if (alive.current) setError(e instanceof KioskApiError ? e.message : t.fail);
    } finally {
      if (alive.current) setState("idle");
    }
  };

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  const start = async () => {
    if (opening.current) return;
    opening.current = true;
    setError(""); setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (alive.current) void send(new Blob(chunks, { type: rec.mimeType }));
      };
      recorder.current = rec;
      rec.start();
      setState("recording");
      timer.current = setTimeout(stop, MAX_MS);
    } catch {
      setError(t.noMic);
    } finally {
      opening.current = false;
    }
  };

  return (
    <div style={{ flex: "none", borderBottom: "2px solid var(--k-divider)", background: "var(--k-bg)", maxHeight: "55%", overflowY: "auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20, padding: "14px 32px" }}>
        <button
          onClick={state === "recording" ? stop : start}
          disabled={state === "busy"}
          className="k-press"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            height: 60,
            padding: "0 26px",
            ...HEAD,
            fontSize: 20,
            background: state === "recording" ? "var(--k-green-600)" : "var(--k-accent)",
            color: "#fff",
          }}
        >
          {state === "busy" ? <Loader2 size={24} className="animate-spin" /> : state === "recording" ? <Square size={22} /> : <Mic size={24} />}
          {state === "busy" ? t.busy : state === "recording" ? t.stop : t.start}
        </button>
        <div style={{ flex: 1, fontSize: 17, color: "var(--k-n-700)" }}>
          {error || (result ? `${t.heard}: «${result.text}»` : t.hint)}
        </div>
        {(result || error) && (
          <button onClick={() => { setResult(null); setError(""); }} aria-label="close" style={{ padding: 10 }}>
            <X size={24} />
          </button>
        )}
      </div>

      {result && !result.options.length && (
        <div style={{ padding: "0 32px 14px", fontSize: 18 }}>{t.none}</div>
      )}
      {result && result.options.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, padding: "0 32px 16px" }}>
          {result.options.map((o) => (
            <button
              key={o.service.id + (o.doctor?.id || "")}
              onClick={() => onPick(o, result)}
              className="k-press"
              style={{ textAlign: "left", padding: "14px 18px", border: "2px solid var(--k-accent-300)", background: "var(--k-accent-100)" }}
            >
              <div style={{ ...HEAD, fontSize: 20 }}>{o.service.name}</div>
              <div style={{ fontSize: 16, color: "var(--k-n-700)", marginTop: 4 }}>
                {o.doctor ? `${o.doctor.name} · ${deptLabel(o.doctor.specialty)} · ` : ""}
                {fmtSum(o.service.price)}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
