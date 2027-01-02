import type { SupabaseClient } from "@supabase/supabase-js";
import { ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { todayIso } from "@/lib/format";
import { vehicleName } from "@/lib/vehicle-name";
import type { VehicleType } from "@/lib/types";
import { warrantyState } from "@/lib/workshop-warranty";
import { WARRANTY_COLUMNS, WarrantyList, type WarrantyRow } from "./WarrantyList";

type Raw = Omit<WarrantyRow, "vehicle" | "workshop"> & {
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; current_km: number; vehicle_type: VehicleType } | null; workshops: { name: string } | null; service_orders: { id: string; number: number } | null;
};

/** Garantias dos veículos da conta: vigentes à vista, vencidas recolhidas. */
export async function WarrantiesPanel({ supabase, vehicleIds }: { supabase: SupabaseClient; vehicleIds: string[] }) {
  const today = todayIso();
  const { data, error, count } = vehicleIds.length
    ? await supabase.from("warranties").select(`${WARRANTY_COLUMNS}, vehicles(make_name, model_name, model_year, plate, hull_registration, current_km, vehicle_type), workshops(name), service_orders(id, number)`, { count: "exact" })
        .in("vehicle_id", vehicleIds).order("warranty_until", { nullsFirst: false }).limit(200)
    : { data: [], error: null, count: 0 };
  const rows = ((data ?? []) as unknown as Raw[]).map((r): WarrantyRow => ({
    ...r, vehicle: r.vehicles ? vehicleName(r.vehicles) : null, currentKm: r.vehicles?.current_km ?? null, type: r.vehicles?.vehicle_type, workshop: r.workshops?.name ?? null, soId: r.service_orders?.id ?? null, soNumber: r.service_orders?.number ?? null,
  }));
  const expired = rows.filter((r) => warrantyState(r, today, r.currentKm) === "expired");
  const live = rows.filter((r) => !expired.includes(r));
  return (
    <Card id="garantias" className="scroll-mt-24 p-5">
      <h2 className="mb-1 flex items-center gap-2 font-bold"><ShieldCheck className="size-5 text-accent-600" aria-hidden /> Garantias</h2>
      <p className="mb-4 text-[15px] text-slate-600">Avisamos 30 dias, 7 dias e no dia em que uma garantia vence.</p>
      {error ? <p className="text-[15px] text-status-overdue-ink">Não foi possível carregar as garantias agora.</p>
        : rows.length === 0 ? <p className="text-[15px] text-slate-600">As garantias de peças e serviços registradas pelas oficinas aparecem aqui, com nota fiscal e foto.</p> : (
        <>
          {live.length > 0 ? <WarrantyList rows={live} today={today} /> : <p className="text-[15px] text-slate-600">Nenhuma garantia vigente.</p>}
          {expired.length > 0 && <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-brand-700">Vencidas ({expired.length})</summary><div className="pt-2"><WarrantyList rows={expired} today={today} /></div></details>}
          {(count ?? 0) > rows.length && <p className="mt-3 text-[13px] text-slate-600">Mostrando {rows.length} de {count} garantias, da que vence primeiro para a última.</p>}
        </>
      )}
    </Card>
  );
}
