import "server-only";
import type { VehicleType } from "@/lib/types";
import { isWatercraft } from "@/lib/usage";
import type { ApiContext } from "./http";
import { isUuid } from "./cursor";

/** Colunas públicas. Observações, fotos, documentos e autores nunca entram aqui. */
export const VEHICLE_COLUMNS = "id, vehicle_type, make_name, model_name, version_name, manufacture_year, model_year, engine, fuel, plate, hull_registration, color, current_km, current_km_updated_at, archived_at, created_at";
interface VehicleRow {
  id: string; vehicle_type: VehicleType; make_name: string; model_name: string; version_name: string | null; manufacture_year: number | null; model_year: number | null;
  engine: string | null; fuel: string | null; plate: string | null; hull_registration: string | null; color: string | null; current_km: number; current_km_updated_at: string; archived_at: string | null; created_at: string;
}
export function vehicleDto(v: VehicleRow) {
  return {
    id: v.id, type: v.vehicle_type, make: v.make_name, model: v.model_name, version: v.version_name, manufacture_year: v.manufacture_year, model_year: v.model_year,
    engine: v.engine, fuel: v.fuel, plate: v.plate, hull_registration: v.hull_registration, color: v.color, odometer_km: v.current_km, usage_unit: isWatercraft(v.vehicle_type) ? "hour" : "km", odometer_updated_at: v.current_km_updated_at,
    archived: v.archived_at !== null, created_at: v.created_at,
  };
}

export async function listVehicles(ctx: ApiContext, o: { limit: number; after: string | null; archived: boolean }) {
  let q = ctx.admin.from("vehicles").select(VEHICLE_COLUMNS).eq("org_id", ctx.orgId).order("id").limit(o.limit + 1);
  q = o.archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  if (o.after) q = q.gt("id", o.after);
  const { data, error } = await q;
  if (error) throw error;
  return data as VehicleRow[];
}

/** Único caminho para chegar a um veículo: sempre pela conta da chave. */
export async function findVehicle(ctx: ApiContext, id: string) {
  if (!isUuid(id)) return null;
  const { data, error } = await ctx.admin.from("vehicles").select(VEHICLE_COLUMNS).eq("org_id", ctx.orgId).eq("id", id).maybeSingle();
  if (error) throw error;
  return data as VehicleRow | null;
}

export async function listForecasts(ctx: ApiContext, vehicleId: string) {
  const { data, error } = await ctx.admin.from("maintenance_schedules")
    .select("status, due_km, estimated_due_date, due_by, remaining_km, remaining_days, computed_at, maintenance_catalog!inner(code, name, system)")
    .eq("vehicle_id", vehicleId).eq("is_enabled", true).neq("status", "not_configured").order("estimated_due_date", { nullsFirst: false });
  if (error) throw error;
  type Row = { status: string; due_km: number | null; estimated_due_date: string | null; due_by: string | null; remaining_km: number | null; remaining_days: number | null; computed_at: string | null; maintenance_catalog: { code: string; name: string; system: string } };
  return (data as unknown as Row[]).map((s) => ({
    code: s.maintenance_catalog.code, name: s.maintenance_catalog.name, system: s.maintenance_catalog.system, status: s.status, due_by: s.due_by,
    due_km: s.due_km, due_date: s.estimated_due_date, remaining_km: s.remaining_km, remaining_days: s.remaining_days, computed_at: s.computed_at,
  }));
}

export async function listRecords(ctx: ApiContext, vehicleId: string, o: { limit: number; after: string[] | null }) {
  let q = ctx.admin.from("maintenance_records")
    .select("id, title, performed_at, km, performer_type, labor_cost_cents, parts_cost_cents, total_cost_cents, created_at, maintenance_record_items(maintenance_catalog(code, name))")
    .eq("org_id", ctx.orgId).eq("vehicle_id", vehicleId).is("voided_at", null)
    .order("performed_at", { ascending: false }).order("id", { ascending: false }).limit(o.limit + 1);
  if (o.after) q = q.or(`performed_at.lt.${o.after[0]},and(performed_at.eq.${o.after[0]},id.lt.${o.after[1]})`);
  const { data, error } = await q;
  if (error) throw error;
  type Row = { id: string; title: string; performed_at: string; km: number; performer_type: string; labor_cost_cents: number; parts_cost_cents: number; total_cost_cents: number; created_at: string; maintenance_record_items: { maintenance_catalog: { code: string; name: string } }[] };
  return (data as unknown as Row[]).map((r) => ({
    id: r.id, title: r.title, performed_at: r.performed_at, odometer_km: r.km, performed_by: r.performer_type,
    labor_cost_cents: r.labor_cost_cents, parts_cost_cents: r.parts_cost_cents, total_cost_cents: r.total_cost_cents,
    items: r.maintenance_record_items.map((i) => ({ code: i.maintenance_catalog.code, name: i.maintenance_catalog.name })), created_at: r.created_at,
  }));
}
