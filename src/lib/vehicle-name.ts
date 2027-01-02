import { isWatercraft } from "@/lib/usage";
import type { VehicleType } from "@/lib/types";
import { formatPlate, vehicleLabel } from "@/lib/format";

export interface NamedVehicle { make_name: string; model_name: string; model_year?: number | null; plate?: string | null; hull_registration?: string | null; vehicle_type?: VehicleType | null }

/**
 * Nome do veículo em listas, seletores e gráficos: "Fiat Strada · ABC-1D23". A placa separa veículos do mesmo
 * modelo; na embarcação vale a inscrição. Sem ela, entra o ano.
 */
export function vehicleName(v: NamedVehicle): string {
  const water = v.vehicle_type ? isWatercraft(v.vehicle_type) : false;
  const hull = v.hull_registration ?? (water ? v.plate : null);
  if (hull) return `${v.make_name} ${v.model_name} · ${hull}`;
  if (water) return `${vehicleLabel(v)} · sem inscrição`;
  return v.plate ? `${v.make_name} ${v.model_name} · ${formatPlate(v.plate)}` : `${vehicleLabel(v)} · sem placa`;
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Nome para e-mail, push e aviso, que aparecem em tela bloqueada e em caixa compartilhada: sem placa quando o modelo e o
 * ano bastam. Se outro veículo da conta puder ser confundido com ele, entra o nome completo das listas, com a placa.
 */
export function alertVehicleNames(vehicles: (NamedVehicle & { id: string })[]): Map<string, string> {
  const full = vehicleNames(vehicles);
  return new Map(vehicles.map((v) => {
    const twin = vehicles.some((o) => o.id !== v.id && sameText(o.make_name, v.make_name) && sameText(o.model_name, v.model_name)
      && (!o.model_year || !v.model_year || o.model_year === v.model_year));
    return [v.id, twin ? full.get(v.id)! : vehicleLabel(v)];
  }));
}

/** Nome de cada veículo, sem repetição. Iguais e sem placa levam um código tirado do id, que é o mesmo em todas as telas. */
export function vehicleNames(vehicles: (NamedVehicle & { id: string })[]): Map<string, string> {
  const times = new Map<string, number>();
  for (const v of vehicles) times.set(vehicleName(v), (times.get(vehicleName(v)) ?? 0) + 1);
  return new Map(vehicles.map((v) => {
    const name = vehicleName(v);
    return [v.id, times.get(name) === 1 ? name : `${name}, cód. ${v.id.slice(0, 4).toUpperCase()}`];
  }));
}
