import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeForecast, HOUR_THRESHOLDS, resolveBaseline, resolveInterval, type Forecast, type IntervalRule, type RecordLike } from "./engine";
import type { CatalogItem, IntervalRow, Vehicle } from "@/lib/types";
import { mustData } from "@/lib/db-result";
import { fetchAll } from "@/lib/paginate";
import { todayIso } from "@/lib/format";
import { hasTractionBattery, isElectric, usageUnit } from "@/lib/usage";

export function toRule(row: IntervalRow): IntervalRule {
  return {
    id: row.id,
    scope: row.vehicle_id ? "vehicle" : row.version_id ? "version" : "model",
    kmInterval: row.km_interval,
    monthsInterval: row.months_interval,
    severeKmInterval: row.severe_km_interval,
    severeMonthsInterval: row.severe_months_interval,
    sourceType: row.source_type,
    sourceReference: row.source_reference,
    confidence: row.confidence,
    updatedAt: row.updated_at,
  };
}

/** Serve a este veículo? Pelo tipo e pela energia: elétrico puro não tem óleo do motor nem velas. */
export function catalogAppliesTo(item: Pick<CatalogItem, "applies_to" | "energy">, v: Pick<Vehicle, "vehicle_type" | "fuel">) {
  if (item.energy === "combustion" && isElectric(v)) return false;
  if (item.energy === "traction_battery" && !hasTractionBattery(v)) return false;
  return !item.applies_to || item.applies_to.length === 0 || item.applies_to.includes(v.vehicle_type);
}

/** Itens fora do tipo do veículo que ele já usa (intervalo, registro, agendamento ou OS), por veículo: continuam visíveis. */
export async function catalogInUse(supabase: SupabaseClient, vehicleIds: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>(vehicleIds.map((id) => [id, new Set()]));
  if (!vehicleIds.length) return out;
  const rows = mustData(await supabase.rpc("catalog_in_use", { p_vehicles: vehicleIds }), "itens já usados no veículo") as { vehicle_id: string; catalog_id: string }[];
  for (const r of rows) out.get(r.vehicle_id)?.add(r.catalog_id);
  return out;
}

export interface VehicleForecastItem {
  catalog: CatalogItem;
  interval: IntervalRow | null;
  forecast: Forecast;
  isEnabled: boolean;
}

interface RecordRow { id: string; performed_at: string; km: number; voided_at: string | null; maintenance_record_items: { catalog_id: string }[] }

/**
 * Recalcula e grava as previsões de todos os itens do catálogo para um veículo.
 * DEVE ser chamado com o cliente admin somente após verificar que o usuário
 * tem acesso ao veículo (ou por jobs internos).
 */
export async function recomputeVehicleSchedules(admin: SupabaseClient, vehicleId: string, today = todayIso()) {
  const { data: vehicle, error: vErr } = await admin.from("vehicles").select("*").eq("id", vehicleId).single<Vehicle>();
  if (vErr || !vehicle) throw new Error(`Veículo não encontrado: ${vehicleId}`);

  const scopeFilters = [`vehicle_id.eq.${vehicle.id}`];
  if (vehicle.version_id) scopeFilters.push(`version_id.eq.${vehicle.version_id}`);
  if (vehicle.model_id) scopeFilters.push(`model_id.eq.${vehicle.model_id}`);

  const [catalogRes, intervalsRes, recordRows, schedulesRes, apptRes, inUse] = await Promise.all([
    admin.from("maintenance_catalog").select("*").eq("is_active", true).order("sort_order"),
    admin.from("maintenance_intervals").select("*").eq("is_active", true).or(scopeFilters.join(",")),
    // Sem o histórico inteiro, a última troca poderia ficar de fora e a previsão sairia errada.
    // Com mesma data e km vale o primeiro registrado: um registro repetido não abre outro ciclo.
    fetchAll<RecordRow>((from, to) => admin.from("maintenance_records").select("id, performed_at, km, voided_at, maintenance_record_items(catalog_id)", { count: "exact" })
      .eq("vehicle_id", vehicle.id).order("created_at").order("id").range(from, to).returns<RecordRow[]>()),
    admin.from("maintenance_schedules").select("catalog_id, is_enabled").eq("vehicle_id", vehicle.id),
    admin.from("appointments").select("catalog_ids").eq("vehicle_id", vehicle.id).eq("status", "confirmed").gte("confirmed_start", new Date().toISOString()),
    catalogInUse(admin, [vehicle.id]),
  ]);
  for (const r of [catalogRes, intervalsRes, schedulesRes, apptRes]) if (r.error) throw r.error;

  const intervals = intervalsRes.data as IntervalRow[];
  const records: RecordLike[] = recordRows
    .map((r) => ({ id: r.id, performedAt: r.performed_at, km: r.km, voided: r.voided_at != null, catalogIds: r.maintenance_record_items.map((i) => i.catalog_id) }));
  const enabled = new Map((schedulesRes.data as { catalog_id: string; is_enabled: boolean }[]).map((s) => [s.catalog_id, s.is_enabled]));
  // Previsão já gravada é sempre recalculada, mesmo fora do tipo: parada no tempo, continuaria alertando.
  const catalog = (catalogRes.data as CatalogItem[]).filter((c) => catalogAppliesTo(c, vehicle) || enabled.has(c.id) || inUse.get(vehicle.id)?.has(c.id));
  const booked = new Set((apptRes.data as { catalog_ids: string[] }[]).flatMap((a) => a.catalog_ids));

  const now = new Date().toISOString();
  const items: VehicleForecastItem[] = [];
  const rows = catalog.map((c) => {
    const candidates = intervals.filter((i) => i.catalog_id === c.id);
    const rule = resolveInterval(candidates.map(toRule));
    const intervalRow = rule ? candidates.find((i) => i.id === rule.id) ?? null : null;
    const baseline = resolveBaseline(records, c.id);
    const forecast = computeForecast({
      today,
      interval: rule,
      baseline,
      usage: {
        currentKm: vehicle.current_km,
        currentKmUpdatedAt: vehicle.current_km_updated_at,
        weeklyKmAvg: vehicle.weekly_km_avg,
        severeUsage: vehicle.severe_usage,
      },
      hasAppointment: booked.has(c.id),
      thresholds: usageUnit(vehicle.vehicle_type) === "h" ? HOUR_THRESHOLDS : undefined,
    });
    const isEnabled = enabled.get(c.id) ?? true;
    items.push({ catalog: c, interval: intervalRow, forecast, isEnabled });
    return {
      vehicle_id: vehicle.id,
      catalog_id: c.id,
      interval_id: intervalRow?.id ?? null,
      is_enabled: isEnabled,
      status: forecast.status,
      baseline_km: baseline?.km ?? null,
      baseline_date: baseline?.date ?? null,
      baseline_record_id: baseline?.recordId ?? null,
      cycle_key: forecast.cycleKey,
      due_km: forecast.dueKm,
      due_date_by_time: forecast.dueDateByTime,
      estimated_date_by_km: forecast.estimatedDateByKm,
      estimated_due_date: forecast.estimatedDueDate,
      due_by: forecast.dueBy,
      remaining_km: forecast.remainingKm,
      remaining_days: forecast.remainingDays,
      estimated_current_km: forecast.estimatedCurrentKm,
      computed_at: now,
    };
  });

  if (rows.length) {
    const { error } = await admin.from("maintenance_schedules").upsert(rows, { onConflict: "vehicle_id,catalog_id" });
    if (error) throw error;
  }
  return { vehicle, items };
}
