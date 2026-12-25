"use client";

// Ekrandagi klaviatura — teginish kioskida OS klaviaturasi chiqmasligi
// uchun. Ism uchun harflar, telefon uchun raqamlar.

import { Delete } from "lucide-react";
import { HEAD } from "./ui";

const ROWS_UZ = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L", "'"],
  ["Z", "X", "C", "V", "B", "N", "M", "O'", "G'", "Sh"],
];

const ROWS_RU = [
  ["Й", "Ц", "У", "К", "Е", "Н", "Г", "Ш", "Щ", "З", "Х"],
  ["Ф", "Ы", "В", "А", "П", "Р", "О", "Л", "Д", "Ж", "Э"],
  ["Я", "Ч", "С", "М", "И", "Т", "Ь", "Б", "Ю", "Ъ", "Ё"],
];

// Balandlik ekranga moslashadi: past ekranda ham hamma qator ko'rinadi.
const KEY_HEIGHT = "clamp(40px, 6.2vh, 64px)";

const TONES = {
  key: { background: "var(--k-card)", color: "var(--k-text)" },
  muted: { background: "var(--k-n-300)", color: "var(--k-text)" },
  accent: { background: "var(--k-lime)", color: "var(--k-lime-ink)" },
} as const;

function Key({
  label,
  onTap,
  width,
  flex,
  tone = "key",
  children,
}: {
  label?: string;
  onTap: () => void;
  width?: number;
  flex?: number;
  tone?: keyof typeof TONES;
  children?: React.ReactNode;
}) {
  const rest = TONES[tone];
  const release = (el: HTMLElement) => {
    el.style.transform = "";
    el.style.background = rest.background;
    el.style.color = rest.color;
  };
  return (
    <button
      onClick={onTap}
      style={{
        height: KEY_HEIGHT,
        width,
        flex,
        maxWidth: flex ? 118 : undefined,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...HEAD,
        fontSize: 22,
        borderRadius: 12,
        boxShadow: "0 1px 2px rgba(16,24,40,.18)",
        transition: "background .12s ease, transform .08s ease",
        ...rest,
      }}
      onPointerDown={(e) => {
        e.currentTarget.style.transform = "scale(.93)";
        e.currentTarget.style.background = "var(--k-accent)";
        e.currentTarget.style.color = "#fff";
      }}
      onPointerUp={(e) => release(e.currentTarget)}
      onPointerLeave={(e) => release(e.currentTarget)}
    >
      {children ?? label}
    </button>
  );
}

export function OnScreenKeyboard({
  mode,
  lang,
  onKey,
  onBackspace,
  onClear,
  labels,
}: {
  mode: "letters" | "digits" | "idle";
  lang: "uz" | "ru";
  onKey: (ch: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  labels: { space: string; clear: string; hint: string };
}) {
  return (
    <div
      style={{
        flex: "none",
        background: "var(--k-surface)",
        padding: "10px 20px",
        borderRadius: "24px 24px 0 0",
      }}
    >
      {mode === "idle" && (
        <div
          style={{
            height: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--k-n-600)",
            ...HEAD,
            fontSize: 20,
          }}
        >
          {labels.hint}
        </div>
      )}

      {mode === "letters" && (
        <div style={{ display: "grid", gap: 6 }}>
          {(lang === "ru" ? ROWS_RU : ROWS_UZ).map((row, i) => (
            <div key={i} style={{ display: "flex", gap: 6, justifyContent: "center" }}>
              {row.map((k) => (
                <Key key={k} label={k} flex={1} onTap={() => onKey(k)} />
              ))}
            </div>
          ))}
          <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
            <Key flex={1} onTap={() => onKey(" ")}>
              <span style={{ fontSize: 17 }}>{labels.space}</span>
            </Key>
            <Key width={150} tone="muted" onTap={onBackspace}>
              <Delete size={28} strokeWidth={2} />
            </Key>
            <Key width={170} tone="accent" onTap={onClear}>
              <span style={{ fontSize: 17 }}>{labels.clear}</span>
            </Key>
          </div>
        </div>
      )}

      {mode === "digits" && (
        <div style={{ display: "flex", gap: 10, justifyContent: "center", alignItems: "flex-start" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 96px)", gap: 6 }}>
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((d) => (
              <Key key={d} label={d} onTap={() => onKey(d)} />
            ))}
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            <Key width={160} tone="muted" onTap={onBackspace}>
              <Delete size={28} strokeWidth={2} />
            </Key>
            <Key width={160} tone="accent" onTap={onClear}>
              <span style={{ fontSize: 17 }}>{labels.clear}</span>
            </Key>
          </div>
        </div>
      )}
    </div>
  );
}
