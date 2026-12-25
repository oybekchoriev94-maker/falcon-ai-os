"use client";

// Kiosk uchun umumiy primitivlar. Tailwind emas, inline style —
// kiosk o'z dizayn tokenlarida (--k-*) yashaydi va dashboard
// mavzusidan mustaqil bo'lishi kerak.

import type { CSSProperties, ReactNode } from "react";

export const HEAD: CSSProperties = {
  fontFamily: "var(--font-kiosk), system-ui, sans-serif",
  fontWeight: 700,
  letterSpacing: "-0.01em",
};

export const KICKER: CSSProperties = {
  fontSize: 15,
  fontWeight: 600,
};

/** Bo'lim sarlavhasi: kichik rangli yorliq + katta sarlavha */
export function ScreenTitle({
  kicker,
  title,
  sub,
  right,
}: {
  kicker?: string;
  title: string;
  sub?: string;
  right?: ReactNode;
}) {
  return (
    <div
      style={{
        flex: "none",
        padding: "14px 32px 12px",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 24,
      }}
    >
      <div>
        {kicker && <div style={{ ...KICKER, color: "var(--k-accent)" }}>{kicker}</div>}
        <h2 style={{ ...HEAD, fontSize: 34, margin: "8px 0 0" }}>{title}</h2>
        {sub && <div style={{ fontSize: 18, color: "var(--k-n-700)", marginTop: 6 }}>{sub}</div>}
      </div>
      {right}
    </div>
  );
}

/** O'ng tomondagi kontekst yorlig'i (masalan "Xizmat: UZI") */
export function ContextLabel({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div style={{ textAlign: "right", maxWidth: 420 }}>
      <div style={{ ...KICKER, fontSize: 13, color: "var(--k-n-700)" }}>
        {label}
      </div>
      <div style={{ ...HEAD, fontSize: 19, lineHeight: 1.25 }}>{value}</div>
    </div>
  );
}

/** Kalit → qiymat qatori (xulosa va chiptada) */
export function SummaryRow({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div
      style={{
        padding: "10px 0",
        display: "grid",
        gridTemplateColumns: "230px 1fr",
        gap: 20,
        alignItems: "baseline",
      }}
    >
      <div style={{ fontSize: 15, color: "var(--k-n-700)" }}>
        {k}
      </div>
      <div style={{ ...HEAD, fontSize: 21, lineHeight: 1.25 }}>{v}</div>
    </div>
  );
}

export function SummaryList({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        background: "var(--k-card)",
        border: "1px solid var(--k-line)",
        borderRadius: 20,
        padding: "2px 20px",
      }}
    >
      {children}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        padding: 64,
        color: "var(--k-n-600)",
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          border: "3px solid var(--k-n-300)",
          borderTopColor: "var(--k-accent)",
          borderRadius: "50%",
          animation: "spin .8s linear infinite",
        }}
      />
      {label && <div style={{ fontSize: 17 }}>{label}</div>}
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  );
}

export function EmptyState({ msg }: { msg: string }) {
  return (
    <div
      style={{
        margin: 32,
        padding: "48px 32px",
        textAlign: "center",
        fontSize: 20,
        color: "var(--k-n-600)",
        border: "1px solid var(--k-line)",
      }}
    >
      {msg}
    </div>
  );
}

export function ErrorBanner({ msg }: { msg: string }) {
  return (
    <div
      style={{
        margin: "0 32px 12px",
        padding: "14px 18px",
        background: "var(--k-red-100)", borderRadius: 16,
        color: "var(--k-red-700)",
        fontSize: 17,
      }}
    >
      {msg}
    </div>
  );
}
