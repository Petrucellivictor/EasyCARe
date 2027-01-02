import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { dueBy } from "@/lib/maintenance/due";
import type { FuelType, VehicleType } from "@/lib/types";
import type { TwinVehicle } from "./TwinScene";

interface Row {
  catalog_id: string; status: MaintenanceStatus; is_enabled: boolean; estimated_due_date: string | null; remaining_km: number | null; remaining_days: number | null;
  due_by: "km" | "time" | null; due_km: number | null; baseline_km: number | null; maintenance_catalog: { name: string; system: string };
}

/** Do veículo e do plano para a cena em raio-X. Itens sem intervalo entram sem situação, em cinza. */
export function toTwin(v: { id: string; vehicle_type: VehicleType; fuel: FuelType | null; current_km: number | null; weekly_km_avg: number | null }, schedules: Row[], canLog: boolean): TwinVehicle {
  // O que falta é contado da quilometragem estimada de hoje (última leitura mais a média), e a viagem parte dela.
  const today = Math.max(v.current_km ?? 0, ...schedules.map((s) => (s.due_km != null && s.remaining_km != null ? s.due_km - s.remaining_km : 0)));
  return {
    id: v.id, type: v.vehicle_type, electric: v.fuel === "electric", km: v.current_km, today: v.current_km == null ? null : today, weekly: v.weekly_km_avg,
    items: schedules.filter((s) => s.is_enabled).map((s) => ({
      id: s.catalog_id, system: s.maintenance_catalog.system, name: s.maintenance_catalog.name, status: s.status,
      due: s.status === "needs_baseline" ? "falta a última vez" : s.status === "not_configured" ? "sem plano" : dueBy(s, v.vehicle_type),
      remaining_km: s.remaining_km, remaining_days: s.remaining_days, due_by: s.due_by, at: s.due_km, interval: s.due_km != null && s.baseline_km != null ? s.due_km - s.baseline_km : null,
      href: `/app/veiculos/${v.id}?aba=manutencoes&item=${s.catalog_id}#item-${s.catalog_id}`, logHref: canLog ? `/app/veiculos/${v.id}/registrar?item=${s.catalog_id}` : null,
    })),
  };
}

/** Só o que o retrato do veículo precisa: sistema e situação. */
export const twinItems = (schedules: { is_enabled: boolean; status: MaintenanceStatus; maintenance_catalog: { system: string } }[]) =>
  schedules.filter((s) => s.is_enabled).map((s) => ({ system: s.maintenance_catalog.system, status: s.status }));
