import { Droplets, Fuel, Gauge, Wallet } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { FILL_FUEL_LABEL, FILL_FUEL_UNIT, consumptionSegments, summarizeFuel, totalCostPerKm, type FuelLog, type ServiceCost } from "@/lib/fuel";
import { fetchAll } from "@/lib/paginate";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayIso } from "@/lib/format";
import { formatUsage, isElectric, usageUnit } from "@/lib/usage";
import type { FuelType, VehicleType } from "@/lib/types";
import { createFuelLog, voidFuelLog } from "@/app/app/veiculos/abastecimento-actions";
import { FuelForm, VoidForm } from "@/app/app/veiculos/[id]/forms";

export interface FuelRow extends FuelLog { station: string | null; void_reason: string | null }

const dec = (n: number, d = 1) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Aba "Abastecimentos": consumo real (tanque cheio a tanque cheio), custo por km e lançamentos. */
export async function FuelPanel({ vehicleId, type, fuel, logs, currentKm, canLogFuel, manage }: {
  vehicleId: string; type: VehicleType; fuel: FuelType | null; logs: FuelRow[]; currentKm: number; canLogFuel: boolean; manage: boolean;
}) {
  const sum = summarizeFuel(logs);
  const segs = consumptionSegments(logs);
  const segByEnd = new Map(segs.map((s) => [s.toId, s]));
  const unit = sum.unit ?? "L";
  const supabase = await createClient();
  const services = segs.length === 0 ? [] : await fetchAll<ServiceCost>((from, to) => supabase.from("maintenance_records").select("km, total_cost_cents", { count: "exact" })
    .eq("vehicle_id", vehicleId).is("voided_at", null).order("id").range(from, to));
  const total = totalCostPerKm(logs, services);
  const sorted = [...logs].sort((a, b) => b.filled_at.localeCompare(a.filled_at) || b.km - a.km);
  const use = usageUnit(type);
  const hours = use === "h";
  // Por km, a média é km por litro. Por hora de motor, o costume é litros por hora.
  const rate = (perUnit: number, u: string) => (hours ? `${dec(1 / perUnit)} ${u}/h` : `${dec(perUnit)} km/${u}`);
  const ev = isElectric({ fuel });
  const per = hours ? "hora" : "km";
  const need = ev ? "Precisa de duas recargas completas" : "Precisa de dois tanques completos";
  const stats = [
    { icon: Gauge, label: "Consumo médio", value: sum.avgKmPerUnit != null ? rate(sum.avgKmPerUnit, unit) : "—", hint: sum.lastKmPerUnit != null ? `Último trecho: ${rate(sum.lastKmPerUnit, unit)}` : need },
    { icon: Droplets, label: `${ev ? "Energia" : "Combustível"} por ${per}`, value: sum.fuelCostPerKmCents != null ? formatBRL(Math.round(sum.fuelCostPerKmCents)) : "—", hint: sum.avgPricePerUnitCents != null ? `Preço médio ${formatBRL(Math.round(sum.avgPricePerUnitCents))}/${unit}` : ev ? "Sem recargas" : "Sem abastecimentos" },
    { icon: Wallet, label: `Custo total por ${per}`, value: total.centsPerKm != null ? formatBRL(Math.round(total.centsPerKm)) : "—", hint: total.km > 0 ? `${ev ? "Energia" : "Combustível"} + manutenção em ${formatUsage(total.km, type)}` : need },
    { icon: Fuel, label: ev ? "Gasto com energia" : "Gasto com combustível", value: formatBRL(sum.totalCents), hint: `${sum.fills} ${ev ? (sum.fills === 1 ? "recarga" : "recargas") : sum.fills === 1 ? "abastecimento" : "abastecimentos"}` },
  ];
  return (
    <div className="space-y-6">
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ icon: Icon, label, value, hint }, i) => (
          <div key={label} className={i === 0 ? "rounded-xl bg-brand-950 p-4 text-white" : "card p-4"}>
            <span className={`grid size-10 place-items-center rounded-[10px] ${i === 0 ? "bg-white/10 text-[#2ec4b6]" : "bg-slate-100 text-ink"}`}><Icon className="size-5" aria-hidden /></span>
            <div className={`mt-3 text-[13px] ${i === 0 ? "text-[#9fb0c8]" : "text-slate-500"}`}>{label}</div>
            <div className="num text-xl font-semibold">{value}</div>
            <div className={`mt-0.5 text-[13px] ${i === 0 ? "text-[#9fb0c8]" : "text-slate-500"}`}>{hint}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="p-5">
          <h2 className="mb-3 text-lg font-bold">{ev ? "Recargas" : "Abastecimentos"}</h2>
          {sorted.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-slate-300 p-6 text-center">
              <Fuel className="mx-auto size-6 text-slate-400" aria-hidden />
              <p className="mt-2 font-semibold">{ev ? "Nenhuma recarga ainda" : "Nenhum abastecimento ainda"}</p>
              <p className="text-sm text-slate-500">Lance cada {ev ? "recarga" : "abastecimento"} com {hours ? "as horas" : "a km"} do painel. Com {ev ? "duas recargas completas" : "dois tanques completos"}, mostramos o consumo real.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {sorted.map((l) => {
                const seg = segByEnd.get(l.id);
                const u = FILL_FUEL_UNIT[l.fuel];
                return (
                  <li key={l.id} className={`py-3 ${l.voided_at ? "opacity-60" : ""}`}>
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="min-w-0">
                        <div className="font-semibold">{FILL_FUEL_LABEL[l.fuel]} · <span className="num">{dec(l.quantity, 2)} {u}</span>{!l.full_tank && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[13px] font-medium text-slate-600">parcial</span>}</div>
                        <div className="text-sm text-slate-500"><span className="num">{formatDate(l.filled_at)} · {formatUsage(l.km, type)}</span>{l.station ? ` · ${l.station}` : ""}</div>
                        {l.voided_at && <div className="text-sm text-status-overdue-ink">Anulado: {l.void_reason}</div>}
                      </div>
                      <div className="text-right">
                        <div className={`num font-semibold ${l.voided_at ? "line-through" : ""}`}>{formatBRL(l.total_cents)}</div>
                        <div className="num text-[13px] text-slate-500">{formatBRL(Math.round(l.total_cents / l.quantity))}/{u}</div>
                        {seg && !l.voided_at && <div className="num mt-0.5 text-[13px] font-semibold text-accent-700">{rate(seg.kmPerUnit, seg.unit)}{seg.mixed ? " · misto" : ""}</div>}
                      </div>
                    </div>
                    {manage && !l.voided_at && <div className="mt-1"><VoidForm action={voidFuelLog.bind(null, vehicleId, l.id)} /></div>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        {canLogFuel && (
          <Card className="h-fit p-5">
            <h2 className="mb-3 text-lg font-bold">{ev ? "Nova recarga" : "Novo abastecimento"}</h2>
            <FuelForm action={createFuelLog.bind(null, vehicleId)} currentKm={currentKm} today={todayIso()} type={type} vehicleFuel={fuel} />
          </Card>
        )}
      </div>
    </div>
  );
}
