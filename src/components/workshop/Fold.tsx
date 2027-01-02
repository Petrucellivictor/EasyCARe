import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** Trecho recolhido dentro de um painel. A seta gira quando abre. */
export function Fold({ label, children, tone = "brand", className = "", summaryClassName = "" }: { label: ReactNode; children: ReactNode; tone?: "brand" | "danger"; className?: string; summaryClassName?: string }) {
  return (
    <details className={className}>
      <summary className={`inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-[10px] text-[15px] font-semibold [&::-webkit-details-marker]:hidden ${tone === "danger" ? "text-status-overdue-ink" : "text-brand-700"} ${summaryClassName}`}>
        <span>{label}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform duration-200 [details[open]>summary>&]:rotate-180" />
      </summary>
      {children}
    </details>
  );
}
