"use client";
import { useState } from "react";
import type { VehicleType } from "@/lib/types";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { statusAfter } from "@/lib/maintenance/travel";
import { TwinScene, type TwinItem } from "@/components/twin/TwinScene";

const TYPES: VehicleType[] = ["car", "motorcycle", "pickup", "van", "truck", "bus"];
/** Valores de exemplo para a demonstração. Não são recomendação de nenhum fabricante, e a tela diz isso. */
const DEMO: [system: string, name: string, km: number, interval: number][] = [
  ["engine", "Óleo e filtro", 700, 10000], ["tires", "Rodízio dos pneus", 1800, 10000], ["brakes", "Pastilhas de freio", 3800, 30000],
  ["cooling", "Líquido de arrefecimento", 6900, 40000], ["transmission", "Óleo do câmbio", 11200, 60000], ["suspension_steering", "Amortecedores", 9400, 50000],
];
const WEEKLY = 400, KM = 48500;
const items: TwinItem[] = DEMO.map(([system, name, km, interval]) => {
  const base = { status: "ok" as const, remaining_km: km, remaining_days: Math.round((km / WEEKLY) * 7), due_by: "km" as const, interval };
  return { id: system, system, name, due: `em ${km.toLocaleString("pt-BR")} km`, ...base, status: statusAfter({ ...base, remaining_km: km + 1 }, 1, WEEKLY), at: KM + km, href: "/cadastro", logHref: null };
});

/** A mesma cena do app na página pública, com dados de exemplo, para mexer antes de criar a conta. */
export function HomeDemo() {
  const [type, setType] = useState<VehicleType>("car");
  return (
    <TwinScene key={type} vehicle={{ id: type, type, electric: false, km: KM, today: KM, weekly: WEEKLY, items }} tall
      header={<div role="group" aria-label="Escolher o tipo de veículo" className="-mx-1 flex gap-1 overflow-x-auto pt-3 [scrollbar-width:none] lg:justify-center">
        {TYPES.map((t) => <button key={t} type="button" aria-pressed={t === type} onClick={() => setType(t)} className={`min-h-11 shrink-0 rounded-xl px-3.5 text-[15px] transition-colors focus-visible:-outline-offset-2 ${t === type ? "bg-slate-200 font-semibold text-ink" : "text-slate-600 hover:text-ink"}`}>{VEHICLE_TYPE_LABEL[t]}</button>)}
      </div>}
      note={<p className="text-center">Gire o veículo, toque nas peças e arraste a régua para ver o que vence. Valores de exemplo, não são recomendação de fabricante.</p>} />
  );
}
