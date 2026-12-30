import { describe, expect, it } from "vitest";
import { consumptionSegments, summarizeFuel, totalCostPerKmCents, type FuelLog } from "@/lib/fuel";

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
  it("custo total por km soma manutenção", () => {
    expect(totalCostPerKmCents(48000, 12000, 1000)).toBe(60);
    expect(totalCostPerKmCents(1, 1, 0)).toBeNull();
  });
});
