import { describe, expect, it } from "vitest";
import { consumptionSegments, summarizeFuel, totalCostPerKm, type FuelLog } from "@/lib/fuel";

const log = (id: string, km: number, quantity: number, total: number, full = true, fuel: FuelLog["fuel"] = "gasoline", day = "2026-12-01"): FuelLog =>
  ({ id, filled_at: day, km, fuel, quantity, total_cents: total, full_tank: full });

describe("consumo tanque cheio a tanque cheio", () => {
  it("sem dois tanques cheios não calcula nada", () => {
    expect(consumptionSegments([log("a", 1000, 40, 24000)])).toEqual([]);
    expect(summarizeFuel([log("a", 1000, 40, 24000)]).avgKmPerUnit).toBeNull();
  });
  it("calcula km/l entre tanques cheios somando parciais", () => {
    const s = consumptionSegments([log("a", 1000, 40, 24000), log("b", 1200, 15, 9000, false), log("c", 1500, 25, 15000)]);
    expect(s).toHaveLength(1);
    expect(s[0].km).toBe(500);
    expect(s[0].quantity).toBe(40);
    expect(s[0].kmPerUnit).toBeCloseTo(12.5);
    expect(s[0].costCents).toBe(24000);
  });
  it("ignora o que vem antes do primeiro tanque cheio e os anulados", () => {
    const logs = [log("p", 900, 10, 6000, false), log("a", 1000, 40, 24000), { ...log("x", 1100, 99, 99999), voided_at: "2026-12-02" }, log("c", 1400, 32, 19200)];
    const s = consumptionSegments(logs);
    expect(s).toHaveLength(1);
    expect(s[0].kmPerUnit).toBeCloseTo(12.5);
  });
  it("não mistura unidades (litro com m³ de GNV)", () => {
    const s = consumptionSegments([log("a", 1000, 40, 24000), log("g", 1100, 10, 4000, false, "cng"), log("c", 1400, 20, 12000)]);
    expect(s).toEqual([]);
  });
  it("marca trecho com combustíveis diferentes (flex)", () => {
    const s = consumptionSegments([log("a", 1000, 40, 24000), log("e", 1300, 30, 13000, true, "ethanol")]);
    expect(s[0].mixed).toBe(true);
  });
});

describe("resumo e custo por km", () => {
  it("média ponderada pela distância e custo de combustível por km", () => {
    const r = summarizeFuel([log("a", 0, 40, 24000), log("b", 500, 40, 24000), log("c", 900, 40, 24000)]);
    expect(r.avgKmPerUnit).toBeCloseTo(900 / 80);
    expect(r.lastKmPerUnit).toBeCloseTo(10);
    expect(r.fuelCostPerKmCents).toBeCloseTo(48000 / 900);
    expect(r.trackedKm).toBe(900);
    expect(r.fills).toBe(3);
  });
  it("sem manutenção, o custo total é igual ao do combustível", () => {
    const logs = [log("a", 45100, 40, 24300), log("b", 45550, 38, 22920)];
    expect(Math.round(summarizeFuel(logs).fuelCostPerKmCents!)).toBe(51);
    expect(totalCostPerKm(logs, [])).toEqual({ centsPerKm: 22920 / 450, km: 450 });
  });
  it("só soma a manutenção feita dentro do trecho medido", () => {
    const logs = [log("p", 900, 10, 6000, false), log("a", 1000, 40, 24000), log("c", 1500, 40, 20000), log("d", 1700, 10, 7000, false)];
    const at = (km: number | null) => ({ km, total_cost_cents: 10000 });
    expect(totalCostPerKm(logs, [at(950), at(1000), at(1600), at(null)]).centsPerKm).toBe(40);
    expect(totalCostPerKm(logs, [at(1200), at(1500)])).toEqual({ centsPerKm: 80, km: 500 });
  });
  it("segundo tanque cheio na mesma km entra no trecho que terminou ali", () => {
    const logs = [log("a", 1000, 40, 24000), log("b", 1500, 30, 18000), log("b2", 1500, 10, 6000, true, "gasoline", "2026-12-02"), log("c", 2000, 40, 24000)];
    expect(consumptionSegments(logs).map((s) => [s.km, s.quantity, s.costCents, s.kmPerUnit])).toEqual([[500, 40, 24000, 12.5], [500, 40, 24000, 12.5]]);
    expect(totalCostPerKm(logs, []).centsPerKm).toBe(48);
    // antes do primeiro trecho não há onde somar; gasolina e GNV na mesma parada não viram média
    expect(consumptionSegments([log("a", 1000, 40, 24000), log("a2", 1000, 5, 3000), log("b", 1500, 40, 24000)])[0].costCents).toBe(24000);
    expect(consumptionSegments([log("a", 1000, 40, 24000), log("b", 1500, 30, 18000), log("g", 1500, 10, 4000, true, "cng", "2026-12-02")])).toEqual([]);
  });
  it("sem dois tanques cheios não há custo por km", () => {
    expect(totalCostPerKm([log("a", 1000, 40, 24000), log("b", 1200, 10, 6000, false)], [{ km: 1100, total_cost_cents: 5000 }])).toEqual({ centsPerKm: null, km: 0 });
  });
});
