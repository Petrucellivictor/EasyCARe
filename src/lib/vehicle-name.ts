import { formatPlate, vehicleLabel } from "@/lib/format";

export interface NamedVehicle { make_name: string; model_name: string; model_year?: number | null; plate?: string | null }

/**
 * Nome do veículo em listas, seletores e gráficos: "Fiat Strada · ABC-1D23". A placa separa veículos do mesmo
 * modelo. Sem placa, entra o ano.
 */
export function vehicleName(v: NamedVehicle): string {
  return v.plate ? `${v.make_name} ${v.model_name} · ${formatPlate(v.plate)}` : `${vehicleLabel(v)} · sem placa`;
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
