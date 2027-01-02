import { usageUnit } from "@/lib/usage";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { csvMoney, csvResponse, toCsv } from "@/lib/fleet/csv";
import { availability, fleetRowSchema, rowStatus } from "@/lib/fleet/dashboard";
import { STATUS_STYLE, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { dbErrorMessage } from "@/lib/validation";
import { isoDay, todayIso } from "@/lib/format";

const AVAILABILITY = { available: "Disponível", workshop: "Na oficina", blocked: "Parado pelo checklist" } as const;

/** Planilha da frota inteira. Papel e plano são checados na função do banco. */
export async function GET() {
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("fleet_export", { p_org: ctx.org.id });
  if (error) return Response.json({ error: dbErrorMessage(error.message) }, { status: /FORBIDDEN|PLAN_FEATURE/.test(error.message) ? 403 : 500 });
  const rows = z.array(fleetRowSchema).safeParse(data);
  if (!rows.success) return Response.json({ error: "Não foi possível gerar a planilha." }, { status: 500 });
  const header = ["Placa ou inscrição", "Veículo", "Tipo", "Ano/modelo", "Motorista", "Quilometragem", "Leitura em", "Situação", "Disponibilidade", "Itens vencidos", "Itens urgentes", "Próxima manutenção", "Data prevista",
    "Manutenção em 12 meses (R$)", "Combustível em 12 meses (R$)", "Total em 12 meses (R$)", "Km acompanhada", "Custo por km (R$)", "Unidade do uso"];
  const csv = toCsv(header, rows.data.map((r) => [
    r.plate, `${r.make_name} ${r.model_name}`, VEHICLE_TYPE_LABEL[r.vehicle_type], r.model_year, r.driver_name, r.current_km, isoDay(r.km_updated_at), STATUS_STYLE[rowStatus(r)].label, AVAILABILITY[availability(r)],
    r.overdue, r.urgent, r.next_name, r.next_date, csvMoney(r.maintenance_cents), csvMoney(r.fuel_cents), csvMoney(r.maintenance_cents + r.fuel_cents), r.tracked_km, r.cost_per_km_cents == null ? "" : csvMoney(r.cost_per_km_cents), usageUnit(r.vehicle_type),
  ]));
  return csvResponse(csv, `easycare-frota-${todayIso()}.csv`);
}
