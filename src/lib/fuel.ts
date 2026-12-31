/**
 * Consumo e custo por km a partir dos abastecimentos (regras puras, testadas).
 * Método "tanque cheio a tanque cheio": entre dois tanques cheios, o consumo é
 * a distância percorrida dividida pela soma do que foi abastecido depois do
 * primeiro (inclusive parciais) até o segundo. Sem dois tanques cheios não há
 * média: nada é estimado.
 */
export const FILL_FUELS = ["gasoline", "ethanol", "diesel", "diesel_s10", "cng", "electric", "other"] as const;
export type FillFuel = (typeof FILL_FUELS)[number];

export const FILL_FUEL_LABEL: Record<FillFuel, string> = {
  gasoline: "Gasolina", ethanol: "Etanol", diesel: "Diesel", diesel_s10: "Diesel S10", cng: "GNV", electric: "Energia elétrica", other: "Outro",
};
export const FILL_FUEL_UNIT: Record<FillFuel, "L" | "m³" | "kWh"> = {
  gasoline: "L", ethanol: "L", diesel: "L", diesel_s10: "L", cng: "m³", electric: "kWh", other: "L",
};
export function isFillFuel(v: unknown): v is FillFuel {
  return typeof v === "string" && (FILL_FUELS as readonly string[]).includes(v);
}

export interface FuelLog {
  id: string;
  filled_at: string; // YYYY-MM-DD
  km: number;
  fuel: FillFuel;
  quantity: number;
  total_cents: number;
  full_tank: boolean;
  voided_at?: string | null;
}

export interface Segment { fromId: string; toId: string; km: number; quantity: number; costCents: number; kmPerUnit: number; unit: "L" | "m³" | "kWh"; mixed: boolean }

/** Ordena por km (e data) e ignora anulados. */
function valid(logs: FuelLog[]): FuelLog[] {
  return logs.filter((l) => !l.voided_at).sort((a, b) => a.km - b.km || a.filled_at.localeCompare(b.filled_at));
}

export function consumptionSegments(logs: FuelLog[]): Segment[] {
  const list = valid(logs);
  const out: Segment[] = [];
  let start: FuelLog | null = null;
  let open: Segment | null = null; // trecho que termina no tanque cheio atual
  let qty = 0, cost = 0;
  const units = new Set<string>();
  for (const l of list) {
    if (!start) {
      if (l.full_tank) start = l;
      continue;
    }
    qty += l.quantity;
    cost += l.total_cents;
    units.add(FILL_FUEL_UNIT[l.fuel]);
    if (l.full_tank) {
      const km = l.km - start.km;
      if (km === 0) {
        // Tanque completado de novo na mesma km: faz parte do trecho que acabou ali. Outra unidade (GNV) desfaz a média.
        if (open && units.size === 1 && units.has(open.unit)) {
          open.quantity += qty; open.costCents += cost; open.kmPerUnit = open.km / open.quantity; open.toId = l.id;
        } else if (open) { out.pop(); open = null; }
      } else if (qty > 0 && units.size === 1) {
        const unit = [...units][0] as Segment["unit"];
        const fuels = new Set(list.filter((x) => x.km >= start!.km && x.km <= l.km).map((x) => x.fuel));
        open = { fromId: start.id, toId: l.id, km, quantity: qty, costCents: cost, kmPerUnit: km / qty, unit, mixed: fuels.size > 1 };
        out.push(open);
      } else open = null;
      start = l; qty = 0; cost = 0; units.clear();
    }
  }
  return out;
}

export interface FuelSummary {
  fills: number;
  totalCents: number;
  totalQuantity: number;
  avgKmPerUnit: number | null;
  lastKmPerUnit: number | null;
  unit: "L" | "m³" | "kWh" | null;
  fuelCostPerKmCents: number | null;
  avgPricePerUnitCents: number | null;
  trackedKm: number;
}

export function summarizeFuel(logs: FuelLog[]): FuelSummary {
  const list = valid(logs);
  const segs = consumptionSegments(list);
  const unit = segs.length ? segs[segs.length - 1].unit : null;
  const same = segs.filter((s) => s.unit === unit);
  const segKm = same.reduce((a, s) => a + s.km, 0);
  const segQty = same.reduce((a, s) => a + s.quantity, 0);
  const segCost = same.reduce((a, s) => a + s.costCents, 0);
  const totalCents = list.reduce((a, l) => a + l.total_cents, 0);
  const totalQuantity = list.reduce((a, l) => a + l.quantity, 0);
  return {
    fills: list.length,
    totalCents,
    totalQuantity,
    avgKmPerUnit: segQty > 0 ? segKm / segQty : null,
    lastKmPerUnit: same.length ? same[same.length - 1].kmPerUnit : null,
    unit,
    fuelCostPerKmCents: segKm > 0 ? segCost / segKm : null,
    avgPricePerUnitCents: totalQuantity > 0 ? totalCents / totalQuantity : null,
    trackedKm: list.length > 1 ? list[list.length - 1].km - list[0].km : 0,
  };
}

export interface ServiceCost { km: number | null; total_cost_cents: number }

/**
 * Custo total por km (combustível + manutenção). Os três números saem dos mesmos trechos de
 * tanque cheio a tanque cheio usados no custo do combustível: serviço feito fora deles não entra.
 * Como no combustível, o que aconteceu na km do primeiro tanque cheio pertence ao trecho anterior.
 */
export function totalCostPerKm(logs: FuelLog[], services: ServiceCost[]): { centsPerKm: number | null; km: number } {
  const list = valid(logs);
  const segs = consumptionSegments(list);
  const unit = segs.at(-1)?.unit;
  const kmOf = new Map(list.map((l) => [l.id, l.km]));
  let km = 0, cents = 0;
  for (const s of segs.filter((x) => x.unit === unit)) {
    const from = kmOf.get(s.fromId)!, to = kmOf.get(s.toId)!;
    km += s.km;
    cents += s.costCents + services.reduce((a, r) => a + (r.km != null && r.km > from && r.km <= to ? r.total_cost_cents : 0), 0);
  }
  return { centsPerKm: km > 0 ? cents / km : null, km };
}
