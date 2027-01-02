"use client";
import { useEffect, useRef, useState } from "react";
import { TwinShot } from "@/components/twin/TwinShot";
import { PART_LABEL, partOf } from "@/components/twin/look";
import type { ItemApprovalStatus, VehicleType } from "@/lib/types";

const list = new Intl.ListFormat("pt-BR");

/**
 * O veículo com as peças do orçamento acesas. Dentro do formulário de aprovação, desmarcar um item apaga a peça dele.
 * Só entram itens ligados ao catálogo; sem nenhum, o veículo aparece fechado e sem legenda. Por isso o texto fala do desenho, e não do orçamento inteiro.
 */
export function QuoteTwin({ type, electric, items, className = "" }: { type: VehicleType; electric: boolean; items: { id: string; system: string | null; approval_status: ItemApprovalStatus }[]; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [off, setOff] = useState<string[]>([]);
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    const read = () => setOff([...form.querySelectorAll<HTMLInputElement>("input[name=approved]")].filter((i) => !i.checked).map((i) => i.value));
    // Ao voltar para a página, o navegador pode restaurar o que estava desmarcado.
    const later = () => setTimeout(read); // o evento `reset` chega antes de os campos voltarem
    read(); form.addEventListener("change", read); form.addEventListener("reset", later);
    return () => { form.removeEventListener("change", read); form.removeEventListener("reset", later); };
  }, []);
  const systems = (all: typeof items) => [...new Set(all.flatMap((i) => (i.approval_status !== "rejected" && i.system ? [partOf(i.system) ?? []].flat() : [])))];
  const known = systems(items).length > 0, lit = systems(items.filter((i) => !off.includes(i.id)));
  return (
    <div ref={root} className={className}>
      <TwinShot type={type} electric={electric} solid={!known} items={lit.map((system) => ({ system, status: "scheduled" }))} className="h-44 w-full sm:h-56" />
      {known && <p aria-live="polite" className="text-center text-[15px] text-slate-600">{lit.length ? <>Acesas no desenho: <b className="font-semibold text-ink">{list.format(lit.map((p) => PART_LABEL[p]))}</b></> : "Nada do que está marcado aparece no desenho."}</p>}
    </div>
  );
}
