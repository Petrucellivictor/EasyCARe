/** Painel da frota: leitura validada do banco e regras puras de filtro, ordem e indicadores. */
import { z } from "zod";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { VEHICLE_TYPES } from "@/lib/validation";

const status = z.enum(["ok", "scheduled", "soon", "urgent", "overdue", "not_configured", "needs_baseline"]);
export const fleetRowSchema = z.object({
  id: z.uuid(), vehicle_type: z.enum(VEHICLE_TYPES), make_name: z.string(), model_name: z.string(), model_year: z.number().nullable(), plate: z.string().nullable(),
  current_km: z.number(), km_updated_at: z.string(),
  overdue: z.number(), urgent: z.number(), soon: z.number(), scheduled: z.number(), ok: z.number(), needs_baseline: z.number(),
  next_name: z.string().nullable(), next_status: status.nullable(), next_date: z.string().nullable(), next_days: z.number().nullable(), next_km: z.number().nullable(),
  driver_id: z.string().nullable(), driver_name: z.string().nullable(), in_workshop: z.boolean(), workshop_status: z.string().nullable(),
  check_result: z.enum(["ok", "attention", "blocked"]).nullable(), check_at: z.string().nullable(),
  maintenance_cents: z.number(), fuel_cents: z.number(), tracked_km: z.number().nullable(), tracked_since: z.string().nullable(),
  tracked_cents: z.number(), cost_per_km_cents: z.number().nullable(),
});
export type FleetRow = z.infer<typeof fleetRowSchema>;

export const queueItemSchema = z.object({
  kind: z.enum(["maintenance", "deadline"]), id: z.string(), vehicle_id: z.string(), vehicle: z.string(), vehicle_type: z.enum(VEHICLE_TYPES).default("other"), plate: z.string().nullable(),
  title: z.string(), status: z.enum(["overdue", "urgent"]), days: z.number().nullable(), km: z.number().nullable(), due_on: z.string().nullable(),
});
export type QueueItem = z.infer<typeof queueItemSchema>;
export const monthSchema = z.object({ month: z.string(), labor_cents: z.number(), parts_cents: z.number(), fuel_cents: z.number() });
export type FleetMonth = z.infer<typeof monthSchema>;
export const dashboardSchema = z.object({ vehicles: z.array(fleetRowSchema), queue: z.array(queueItemSchema), months: z.array(monthSchema) });
export const kpiSchema = z.object({
  services: z.number(), plan_services: z.number(), cycles: z.number(), on_time: z.number(), cost_km: z.number(), cost_cents: z.number(), cost_vehicles: z.number(),
});
export type FleetKpis = z.infer<typeof kpiSchema>;

export function rowStatus(r: Pick<FleetRow, "overdue" | "urgent" | "soon" | "scheduled" | "ok" | "needs_baseline">): MaintenanceStatus {
  if (r.overdue) return "overdue";
  if (r.urgent) return "urgent";
  if (r.soon) return "soon";
  if (r.scheduled) return "scheduled";
  if (r.needs_baseline) return "needs_baseline";
  return r.ok ? "ok" : "not_configured";
}

export type Availability = "available" | "workshop" | "blocked";
/** Oficina prevalece: um veículo reprovado no checklist e já na oficina está em reparo. */
export function availability(r: Pick<FleetRow, "in_workshop" | "check_result">): Availability {
  return r.in_workshop ? "workshop" : r.check_result === "blocked" ? "blocked" : "available";
}

export const STATUS_FILTERS = ["attention", "overdue", "urgent", "soon", "ok", "none", "available", "workshop", "blocked"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export const SORTS = ["priority", "name", "km", "cost", "cost_km"] as const;
export type FleetSort = (typeof SORTS)[number];
export interface FleetFilter { q?: string; status?: StatusFilter | null; type?: string | null; driver?: string | null; sort?: FleetSort }

const RANK: Record<MaintenanceStatus, number> = { overdue: 6, urgent: 5, soon: 4, scheduled: 3, needs_baseline: 2, ok: 1, not_configured: 0 };
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function matchesStatus(r: FleetRow, f: StatusFilter): boolean {
  if (f === "available" || f === "workshop" || f === "blocked") return availability(r) === f;
  const s = rowStatus(r);
  if (f === "attention") return s === "overdue" || s === "urgent";
  if (f === "ok") return s === "ok" || s === "scheduled";
  if (f === "none") return s === "not_configured" || s === "needs_baseline";
  return s === f;
}

export function filterFleet(rows: FleetRow[], f: FleetFilter): FleetRow[] {
  const q = fold(f.q?.trim() ?? "");
  const compactPlate = q.replace(/[^a-z0-9]/g, "");
  const out = rows.filter((r) =>
    (!f.status || matchesStatus(r, f.status)) && (!f.type || r.vehicle_type === f.type)
    && (!f.driver || (f.driver === "none" ? !r.driver_id : r.driver_id === f.driver))
    && (!q || fold(`${r.make_name} ${r.model_name} ${r.driver_name ?? ""}`).includes(q) || (compactPlate.length > 0 && fold(r.plate ?? "").includes(compactPlate))));
  const name = (r: FleetRow) => `${r.make_name} ${r.model_name} ${r.plate ?? ""}`;
  const byName = (a: FleetRow, b: FleetRow) => name(a).localeCompare(name(b), "pt-BR");
  const cost = (r: FleetRow) => r.maintenance_cents + r.fuel_cents;
  const cmp: Record<FleetSort, (a: FleetRow, b: FleetRow) => number> = {
    priority: (a, b) => RANK[rowStatus(b)] - RANK[rowStatus(a)] || (a.next_days ?? 1e9) - (b.next_days ?? 1e9),
    name: byName,
    km: (a, b) => b.current_km - a.current_km,
    cost: (a, b) => cost(b) - cost(a),
    cost_km: (a, b) => (b.cost_per_km_cents ?? -1) - (a.cost_per_km_cents ?? -1),
  };
  return out.sort((a, b) => cmp[f.sort ?? "priority"](a, b) || byName(a, b));
}

export interface KpiView { value: number | null; sample: number; needed: number }
/** Abaixo da amostra mínima não há número, só a explicação do que falta. */
export const MIN_CYCLES = 5;
export const MIN_SERVICES = 5;
export function kpiView(k: FleetKpis): { onTime: KpiView; plan: KpiView; costPerKmCents: number | null } {
  return {
    onTime: { value: k.cycles >= MIN_CYCLES ? k.on_time / k.cycles : null, sample: k.cycles, needed: MIN_CYCLES },
    plan: { value: k.services >= MIN_SERVICES ? k.plan_services / k.services : null, sample: k.services, needed: MIN_SERVICES },
    costPerKmCents: k.cost_km > 0 ? k.cost_cents / k.cost_km : null,
  };
}
