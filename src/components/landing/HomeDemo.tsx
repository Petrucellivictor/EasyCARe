"use client";
import { useState } from "react";
import type { VehicleType } from "@/lib/types";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatUsage, isWatercraft } from "@/lib/usage";
import { HOUR_THRESHOLDS } from "@/lib/maintenance/engine";
import { statusAfter } from "@/lib/maintenance/travel";
import { TwinScene, type TwinItem, type TwinVehicle } from "@/components/twin/TwinScene";

/** Valores de exemplo para a demonstração. Não são recomendação de nenhum fabricante, e a tela diz isso. */
type Example = [system: string, name: string, left: number, interval: number][];
const WHEELS: Example = [["tires", "Rodízio dos pneus", 1800, 10000], ["brakes", "Pastilhas de freio", 3800, 30000], ["cooling", "Líquido de arrefecimento", 6900, 40000], ["suspension_steering", "Amortecedores", 9400, 50000]];
const COMBUSTION: Example = [["engine", "Óleo e filtro", 700, 10000], ["transmission", "Óleo do câmbio", 11200, 60000], ...WHEELS];
const ELECTRIC: Example = [["high_voltage", "Inspeção da bateria", 700, 20000], ...WHEELS];
const WATER: Example = [["engine", "Óleo e filtro", 8, 100], ["propulsion", "Inspeção da hélice ou turbina", 18, 50], ["cooling", "Lavagem do arrefecimento", 32, 50], ["hull", "Limpeza do casco", 60, 100]];

function example(type: VehicleType, electric = false): TwinVehicle {
  const water = isWatercraft(type), weekly = water ? 3 : 400, km = water ? 240 : 48500;
  const items: TwinItem[] = (water ? WATER : electric ? ELECTRIC : COMBUSTION).map(([system, name, left, interval]) => {
    const base = { status: "ok" as const, remaining_km: left, remaining_days: Math.round((left / weekly) * 7), due_by: "km" as const, interval };
    return { id: system, system, name, due: `em ${formatUsage(left, type)}`, ...base, status: statusAfter({ ...base, remaining_km: left + 1 }, 1, weekly, water ? HOUR_THRESHOLDS : undefined), at: km + left, href: "/cadastro", logHref: null };
  });
  return { id: electric ? `${type}-e` : type, type, electric, km, today: km, weekly, items };
}
const DEMOS: [label: string, vehicle: TwinVehicle][] = [
  ["Carro", example("car")], ["Moto", example("motorcycle")], ["Carro elétrico", example("car", true)], ["Moto elétrica", example("motorcycle", true)],
  ...(["pickup", "van", "truck", "bus", "jetski", "boat"] as const).map((t): [string, TwinVehicle] => [VEHICLE_TYPE_LABEL[t], example(t)]),
];

/** A mesma cena do app na página pública, com dados de exemplo, para mexer antes de criar a conta. */
export function HomeDemo() {
  const [at, setAt] = useState(0), vehicle = DEMOS[at][1];
  return (
    <TwinScene key={vehicle.id} vehicle={vehicle} tall
      header={<div role="group" aria-label="Escolher o tipo de veículo" className="-mx-1 flex gap-1 overflow-x-auto pt-3 [scrollbar-width:none] lg:justify-center">
        {DEMOS.map(([label], k) => <button key={label} type="button" aria-pressed={k === at} onClick={() => setAt(k)} className={`min-h-11 shrink-0 rounded-xl px-3.5 text-[15px] transition-colors focus-visible:-outline-offset-2 ${k === at ? "bg-slate-200 font-semibold text-ink" : "text-slate-600 hover:text-ink"}`}>{label}</button>)}
      </div>}
      note={<p className="text-center">Gire o veículo, toque nas peças e arraste a régua para ver o que vence. Valores de exemplo, não são recomendação de fabricante.</p>} />
  );
}
