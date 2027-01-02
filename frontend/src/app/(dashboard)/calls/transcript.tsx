"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import type { Call } from "./types";

/** Aziza yig'ib borayotgan ma'lumot: xodim go'shakni olganda qaytadan so'ramaydi */
export function AzizaForm({ call }: { call: Call }) {
  const day = call.ai_date?.split("-").reverse().slice(0, 2).join(".");
  const fields = [
    ["Qabul", call.ai_service],
    ["Kun", day],
    ["Vaqt", call.ai_time],
    ["Ism", call.ai_name],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {fields.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-1.5">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className={cn("break-words text-sm font-medium", !value && "text-muted-foreground")}>{value || "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Transcript({ lines, follow }: { lines: NonNullable<Call["ai_transcript"]>; follow?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [follow, lines.length]);

  return (
    <div ref={box} className="max-h-72 space-y-2 overflow-y-auto rounded-lg border bg-background p-3">
      {lines.map((l, i) => (
        <div key={i} className={cn("flex", l.who === "bemor" && "justify-end")}>
          <p className={cn("max-w-[85%] rounded-2xl px-3 py-1.5 text-sm",
            l.who === "bemor" ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted")}>
            <span className="sr-only">{l.who === "bemor" ? "Bemor: " : "Aziza: "}</span>
            {l.text}
          </p>
        </div>
      ))}
    </div>
  );
}
