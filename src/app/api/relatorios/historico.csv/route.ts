import { usageUnit } from "@/lib/usage";
import type { NextRequest } from "next/server";
import { getContext, requireApiUser } from "@/lib/auth";
import { exportFailed } from "@/lib/export-response";
import { csvDay, csvMoney, csvResponse, toCsv } from "@/lib/fleet/csv";
import { applyHistoryFilters, parseHistoryFilters } from "@/lib/history-filters";
import { PERFORMER_LABEL } from "@/lib/labels";
import { fetchAll } from "@/lib/paginate";
import type { PerformerType, VehicleType } from "@/lib/types";

const HEADER = ["Data", "Veículo", "Placa ou inscrição", "Km", "Serviço", "Itens", "Responsável", "Prestador", "Mão de obra (R$)", "Peças (R$)", "Total (R$)", "Anulado em", "Motivo anulação", "Unidade do uso"];
interface Row {
  performed_at: string; km: number; title: string; performer_type: PerformerType; provider_name: string | null;
  labor_cost_cents: number; parts_cost_cents: number; total_cost_cents: number; voided_at: string | null; void_reason: string | null;
  vehicles: { make_name: string; model_name: string; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType };
  maintenance_record_items: { maintenance_catalog: { name: string; system: string } }[];
}

/** Planilha do histórico da conta em uso, com os mesmos filtros da tela e sem limite de linhas. */
export async function GET(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;
  const parsed = parseHistoryFilters(Object.fromEntries(request.nextUrl.searchParams));
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });
  const { filters } = parsed;
  const ctx = await getContext();
  let rows: Row[];
  try {
    rows = await fetchAll<Row>((from, to) => applyHistoryFilters(ctx.supabase.from("maintenance_records")
      .select("performed_at, km, title, performer_type, provider_name, labor_cost_cents, parts_cost_cents, total_cost_cents, voided_at, void_reason, vehicles(make_name, model_name, plate, hull_registration, vehicle_type), maintenance_record_items(maintenance_catalog(name, system))", { count: "exact" })
      .eq("org_id", ctx.org.id), filters).order("performed_at", { ascending: false }).order("id").range(from, to).returns<Row[]>());
  } catch (e) {
    console.error("[easycare] CSV do histórico falhou:", e instanceof Error ? e.message : e);
    return exportFailed(request, "/app/historico");
  }
  if (filters.sistema) rows = rows.filter((r) => r.maintenance_record_items.some((i) => i.maintenance_catalog.system === filters.sistema));
  return csvResponse(toCsv(HEADER, rows.map((r) => [
    r.performed_at, `${r.vehicles.make_name} ${r.vehicles.model_name}`, r.vehicles.plate ?? r.vehicles.hull_registration, r.km, r.title,
    r.maintenance_record_items.map((i) => i.maintenance_catalog.name).join("; "), PERFORMER_LABEL[r.performer_type], r.provider_name,
    csvMoney(r.labor_cost_cents), csvMoney(r.parts_cost_cents), csvMoney(r.total_cost_cents), csvDay(r.voided_at), r.void_reason, usageUnit(r.vehicles.vehicle_type),
  ])), "easycare-historico.csv");
}
