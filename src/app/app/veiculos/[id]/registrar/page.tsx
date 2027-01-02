import type { Metadata } from "next";
import { getContext } from "@/lib/auth";
import { vehicleAccess } from "@/lib/telemetry/access";
import { mustData } from "@/lib/db-result";
import { getVehicleOr404 } from "@/lib/vehicles";
import { catalogAppliesTo, catalogInUse } from "@/lib/maintenance/service";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { todayIso, vehicleLabel } from "@/lib/format";
import type { CatalogItem } from "@/lib/types";
import { recordMaintenance } from "../../actions";
import { RecordForm } from "./RecordForm";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Registrar manutenção" };

export default async function RegisterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ item?: string }> }) {
  const { id } = await params;
  const { item } = single(await searchParams);
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, id);
  const items = mustData(await ctx.supabase.from("maintenance_catalog").select("*").eq("is_active", true).order("sort_order"), "itens de manutenção");
  const used = (await catalogInUse(ctx.supabase, [v.id])).get(v.id);
  const catalog = (items as CatalogItem[]).filter((c) => catalogAppliesTo(c, v) || used?.has(c.id));
  const { data: past } = await ctx.supabase.from("maintenance_records").select("provider_name").eq("vehicle_id", v.id).is("voided_at", null).not("provider_name", "is", null).order("performed_at", { ascending: false }).limit(60);
  const providers = [...new Set(((past ?? []) as { provider_name: string }[]).map((p) => p.provider_name))].slice(0, 12);
  const allowed = !v.archived_at && (await vehicleAccess(ctx.supabase, v.id)).log;
  return (
    <>
      <PageHeader eyebrow={vehicleLabel(v)} title="Registrar manutenção" description="Serviços em oficina ou feitos por você. Use também para registrar manutenções antigas e iniciar a contagem dos ciclos." />
      {!allowed ? <Notice tone="warn">Não é possível registrar manutenções neste veículo.</Notice> : (
        <Card className="p-5 sm:p-8">
          <RecordForm action={recordMaintenance.bind(null, v.id)} catalog={catalog} today={todayIso()} currentKm={v.current_km} type={v.vehicle_type} providers={providers} preselected={item} />
        </Card>
      )}
    </>
  );
}
