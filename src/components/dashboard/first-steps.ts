import type { MaintenanceStatus } from "@/lib/maintenance/engine";

export interface PlanRow { vehicle_id: string; catalog_id: string; interval_id: string | null; baseline_date: string | null }
export interface FirstStepsState { vehicleId: string | null; intervalDone: boolean; lastDone: boolean; itemId: string | null }

/** Há previsão calculada (intervalo e última realização no mesmo item). */
export const hasForecast = (schedules: { is_enabled: boolean; status: MaintenanceStatus }[]) =>
  schedules.some((s) => s.is_enabled && s.status !== "not_configured" && s.status !== "needs_baseline");

/**
 * O que falta para o veículo ter a primeira previsão: o intervalo de algum item ou,
 * com o intervalo já definido, a última realização. `null` quando já há previsão.
 */
export type PlanGap = { missing: "interval" } | { missing: "last"; itemId: string; itemName: string };
export function planGap(schedules: { catalog_id: string; is_enabled: boolean; status: MaintenanceStatus; maintenance_catalog: { name: string } }[]): PlanGap | null {
  if (hasForecast(schedules)) return null;
  const item = schedules.find((s) => s.is_enabled && s.status === "needs_baseline");
  return item ? { missing: "last", itemId: item.catalog_id, itemName: item.maintenance_catalog.name } : { missing: "interval" };
}

/** Tela em que a pessoa completa o que falta. */
export const planGapHref = (vehicleId: string, gap: PlanGap) =>
  gap.missing === "last" ? `/app/veiculos/${vehicleId}/registrar?item=${gap.itemId}` : `/app/veiculos/${vehicleId}?aba=manutencoes`;

export const MISSING_LAST = "Falta informar a última realização";

/**
 * Situação dos primeiros passos para quem ainda não tem previsão em nenhum veículo.
 * Segue o veículo mais adiantado; o item é o que falta completar (o intervalo e a
 * última realização precisam ser do mesmo item).
 */
export function firstSteps(vehicleIds: string[], rows: PlanRow[]): FirstStepsState {
  const own = rows.filter((r) => vehicleIds.includes(r.vehicle_id));
  const withInterval = own.find((r) => r.interval_id);
  const withLast = own.find((r) => r.baseline_date);
  const row = withInterval ?? withLast;
  return {
    vehicleId: row?.vehicle_id ?? vehicleIds[0] ?? null,
    intervalDone: Boolean(withInterval),
    lastDone: !withInterval && Boolean(withLast),
    itemId: row?.catalog_id ?? null,
  };
}
