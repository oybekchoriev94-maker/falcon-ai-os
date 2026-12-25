"use client";

// Ekran-saver — kiosk bo'sh turganda. Bosilsa bosh sahifaga o'tadi.
//
// Bitta takrorlanuvchi animatsiya bor: "EKRANGA TEGING" sekin
// yonib-o'chadi. Bu bezak emas — uzoqdan turgan odamga ekran tirik
// ekanini bildiradi. Boshqa hech narsa harakatlanmaydi.

import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { HEAD } from "./ui";
import type { KioskT } from "@/lib/kiosk-i18n";

export function Screensaver({
  t,
  clinicName,
  logoUrl,
  onStart,
}: {
  t: KioskT;
  clinicName: string;
  logoUrl?: string | null;
  onStart: () => void;
}) {
  return (
    <button
      onClick={onStart}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 30,
        borderRadius: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "4vh",
        padding: 32,
        textAlign: "center",
        background: "var(--k-card)",
        width: "100%",
      }}
    >
      {logoUrl ? (
        <Image
          src={logoUrl}
          alt={clinicName}
          width={560}
          height={340}
          style={{ objectFit: "contain", width: "min(560px, 70vw)", height: "auto", maxHeight: "42vh" }}
          unoptimized
        />
      ) : (
        <h1 style={{ ...HEAD, fontSize: 64, color: "var(--k-accent)" }}>{clinicName}</h1>
      )}

      <div style={{ fontSize: 22, color: "var(--k-n-700)" }}>
        {t.tBook} · {t.tPrices} · {t.tDoctors} · {t.tQueue}
      </div>

      <div
        className="k-glow"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 18,
          padding: "22px 48px",
          borderRadius: 999,
          background: "var(--k-accent)",
          color: "#fff",
        }}
      >
        <span style={{ ...HEAD, fontSize: 36 }}>{t.touch}</span>
        <ArrowRight size={36} strokeWidth={2} />
      </div>

      <div style={{ fontSize: 17, color: "var(--k-n-600)" }}>
        {t.idleTag} · {t.idleHours}
      </div>
    </button>
  );
}
