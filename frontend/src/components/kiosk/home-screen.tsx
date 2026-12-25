"use client";

// Bosh sahifa — chapda katta "Qabulga yozilish" (asosiy harakat),
// o'ngda "Men keldim" va 4 ta bo'lim kartasi (mini app uslubida).

import { ArrowRight, BedDouble, CalendarPlus, CircleCheckBig, ClipboardList, Stethoscope, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { HEAD } from "./ui";
import type { KioskT } from "@/lib/kiosk-i18n";

function Tile({
  Icon,
  title,
  desc,
  onClick,
  delay,
  tint,
  ink,
}: {
  Icon: LucideIcon;
  title: string;
  desc: string;
  onClick: () => void;
  delay: string;
  tint: string;
  ink: string;
}) {
  return (
    <button
      onClick={onClick}
      className="k-fade k-press"
      style={{
        animationDelay: delay,
        background: "var(--k-card)",
        border: "1px solid var(--k-line)",
        borderRadius: 20,
        padding: "clamp(14px, 2.4vh, 26px)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 10,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <span
        style={{
          width: 56,
          height: 56,
          borderRadius: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: tint,
          color: ink,
        }}
      >
        <Icon size={30} strokeWidth={1.8} />
      </span>
      <span>
        <span style={{ ...HEAD, display: "block", fontSize: 24, lineHeight: 1.15 }}>{title}</span>
        <span style={{ display: "block", fontSize: 16, lineHeight: 1.35, color: "var(--k-n-600)", marginTop: 4 }}>{desc}</span>
      </span>
    </button>
  );
}

export function HomeScreen({
  t,
  onBook,
  onPrices,
  onDoctors,
  onQueue,
  onInpatient,
  onCheckin,
}: {
  t: KioskT;
  onBook: () => void;
  onPrices: () => void;
  onDoctors: () => void;
  onQueue: () => void;
  onInpatient: () => void;
  onCheckin: () => void;
}) {
  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: "grid",
        gridTemplateColumns: "1fr 1.25fr",
        gap: 16,
        padding: 16,
      }}
    >
      <button
        onClick={onBook}
        className="k-fade k-press"
        style={{
          background: "var(--k-accent)",
          color: "#fff",
          borderRadius: 28,
          padding: 36,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <CalendarPlus size={60} strokeWidth={1.5} />
          {/* Asosiy harakat — strelka o'ngga imo qiladi */}
          <ArrowRight className="k-nudge" size={40} strokeWidth={1.8} />
        </span>
        <span>
          <span style={{ display: "block", fontSize: 19, opacity: 0.85, marginBottom: 10 }}>{t.welcome}</span>
          <span style={{ ...HEAD, display: "block", fontSize: 52, lineHeight: 1.04 }}>{t.tBook}</span>
          <span style={{ display: "block", fontSize: 20, opacity: 0.9, marginTop: 14, textWrap: "pretty" }}>{t.tBookDesc}</span>
        </span>
      </button>

      <div style={{ display: "grid", gridTemplateRows: "auto 1fr 1fr", gap: 16, minHeight: 0 }}>
        {/* Eng ustunda — har kuni eng ko'p ishlatiladigan amal: oldindan
            yozilgan bemor kelganini tasdiqlaydi. Shu tasdiqlangunicha u
            navbat ekranida ko'rinmaydi (bosqich U — check-in tizimi). */}
        <button
          onClick={onCheckin}
          className="k-fade k-press"
          style={{
            background: "var(--k-lime)",
            color: "var(--k-lime-ink)",
            borderRadius: 20,
            padding: "clamp(16px, 2.6vh, 28px) 26px",
            display: "flex",
            alignItems: "center",
            gap: 20,
          }}
        >
          <CircleCheckBig size={44} strokeWidth={1.8} />
          <span style={{ flex: 1 }}>
            <span style={{ ...HEAD, display: "block", fontSize: 28 }}>{t.tCheckin}</span>
            <span style={{ display: "block", fontSize: 16 }}>{t.tCheckinDesc}</span>
          </span>
          <ArrowRight size={28} />
        </button>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, minHeight: 0 }}>
          <Tile Icon={ClipboardList} title={t.tPrices} desc={t.tPricesDesc} onClick={onPrices} delay=".06s" tint="#f3e8ff" ink="#7c3aed" />
          <Tile Icon={Stethoscope} title={t.tDoctors} desc={t.tDoctorsDesc} onClick={onDoctors} delay=".12s" tint="#e0f2fe" ink="#0369a1" />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, minHeight: 0 }}>
          <Tile Icon={BedDouble} title={t.tInpatient} desc={t.tInpatientDesc} onClick={onInpatient} delay=".18s" tint="#fef3c7" ink="#b45309" />
          <Tile Icon={Users} title={t.tQueue} desc={t.tQueueDesc} onClick={onQueue} delay=".24s" tint="#d1fae5" ink="#047857" />
        </div>
      </div>
    </div>
  );
}
