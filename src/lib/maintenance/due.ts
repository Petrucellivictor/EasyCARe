import { STATUS_SEVERITY, type MaintenanceStatus } from "./engine";
import { relativeDays } from "@/lib/format";
import { relativeUsage } from "@/lib/usage";
import type { VehicleType } from "@/lib/types";

export interface DueItem {
  catalog_id: string;
  status: MaintenanceStatus;
  estimated_due_date: string | null;
  remaining_km: number | null;
  remaining_days: number | null;
}

/** Limite só por km em veículo sem média semanal: sabemos quantos km faltam, mas não a data. */
export const isUndated = (s: Pick<DueItem, "estimated_due_date" | "remaining_km">) => !s.estimated_due_date && s.remaining_km != null;

/** Quanto falta: "em 12 dias" ou, sem data prevista, "em 500 km" (horas de motor em jet ski e lancha). */
export const dueIn = (s: DueItem, type: VehicleType) => (isUndated(s) ? relativeUsage(s.remaining_km as number, type) : relativeDays(s.remaining_days));

/** O mesmo, na medida que vence antes: limite por km aparece em km, porque a data dele é só uma estimativa. */
export const dueBy = (s: DueItem & { due_by: string | null }, type: VehicleType) => (s.due_by === "km" && s.remaining_km != null ? relativeUsage(s.remaining_km, type) : dueIn(s, type));

/**
 * Mais grave primeiro. Na mesma gravidade, os que têm data vêm antes, por data; depois os sem data, por km restante.
 * Dias e km não são comparados entre si: sem a média semanal, isso seria inventar uma data.
 */
export function compareDue(a: DueItem, b: DueItem): number {
  return STATUS_SEVERITY[b.status] - STATUS_SEVERITY[a.status]
    || Number(!a.estimated_due_date) - Number(!b.estimated_due_date)
    || (a.estimated_due_date ?? "").localeCompare(b.estimated_due_date ?? "")
    || (a.remaining_km ?? Infinity) - (b.remaining_km ?? Infinity) || a.catalog_id.localeCompare(b.catalog_id);
}

/** Tela em que se informa a média de km por semana. */
export const weeklyKmHref = (vehicleId: string) => `/app/veiculos/${vehicleId}/editar#weekly_km_avg`;
