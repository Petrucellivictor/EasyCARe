import type { SupabaseClient } from "@supabase/supabase-js";
import { ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { todayIso, vehicleLabel } from "@/lib/format";
import { warrantyState } from "@/lib/workshop-warranty";
import { WARRANTY_COLUMNS, WarrantyList, type WarrantyRow } from "./WarrantyList";

type Raw = Omit<WarrantyRow, "vehicle" | "workshop"> & {
  vehicles: { make_name: string; model_name: string; model_year: number | null; current_km: number } | null; workshops: { name: string } | null; service_orders: { id: string; number: number } | null;
};

/** Garantias dos veículos da conta: vigentes à vista, vencidas recolhidas. */
export async function WarrantiesPanel({ supabase, vehicleIds }: { supabase: SupabaseClient; vehicleIds: string[] }) {
  const today = todayIso();
  const { data, error } = vehicleIds.length
    ? await supabase.from("warranties").select(`${WARRANTY_COLUMNS}, vehicles(make_name, model_name, model_year, current_km), workshops(name), service_orders(id, number)`)
        .in("vehicle_id", vehicleIds).order("warranty_until", { nullsFirst: false }).limit(200)
    : { data: [], error: null };
  const rows = ((data ?? []) as unknown as Raw[]).map((r): WarrantyRow => ({
    ...r, vehicle: r.vehicles ? vehicleLabel(r.vehicles) : null, currentKm: r.vehicles?.current_km ?? null, workshop: r.workshops?.name ?? null, soId: r.service_orders?.id ?? null, soNumber: r.service_orders?.number ?? null,
  }));
  const expired = rows.filter((r) => warrantyState(r, today, r.currentKm) === "expired");
  const live = rows.filter((r) => !expired.includes(r));
  return (
    <Card id="garantias" className="scroll-mt-24 p-5">
      <h2 className="mb-1 flex items-center gap-2 font-bold"><ShieldCheck className="size-5 text-accent-600" aria-hidden /> Garantias</h2>
      <p className="mb-4 text-sm text-slate-600">Avisamos 30 dias, 7 dias e no dia em que uma garantia vence.</p>
      {error ? <p className="text-sm text-status-overdue-ink">Não foi possível carregar as garantias agora.</p>
        : rows.length === 0 ? <p className="text-sm text-slate-500">As garantias de peças e serviços registradas pelas oficinas aparecem aqui, com nota fiscal e foto.</p> : (
        <>
          {live.length > 0 ? <WarrantyList rows={live} today={today} /> : <p className="text-sm text-slate-500">Nenhuma garantia vigente.</p>}
          {expired.length > 0 && <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-700">Vencidas ({expired.length})</summary><div className="pt-2"><WarrantyList rows={expired} today={today} /></div></details>}
        </>
      )}
    </Card>
  );
}
