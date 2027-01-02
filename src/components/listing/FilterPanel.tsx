"use client";
import { useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";

/** No celular os filtros abrem por botão; no computador ficam sempre visíveis. */
export function FilterPanel({ count, defaultOpen = false, children }: { count: number; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="filtros" className={buttonClass("secondary", "w-full lg:hidden")}>
        <SlidersHorizontal className="size-4" aria-hidden /> {open ? "Esconder filtros" : "Filtros"}{count > 0 && <span className="num rounded-full bg-accent-500 px-1.5 text-[13px] text-brand-950">{count}</span>}
      </button>
      <div id="filtros" className={`${open ? "mt-3" : "hidden"} lg:mt-0 lg:block`}>{children}</div>
    </div>
  );
}
