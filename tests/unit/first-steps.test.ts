import { describe, expect, it } from "vitest";
import { firstSteps, hasForecast } from "@/components/dashboard/first-steps";

const row = (vehicle_id: string, catalog_id: string, interval_id: string | null, baseline_date: string | null) => ({ vehicle_id, catalog_id, interval_id, baseline_date });

describe("primeiros passos", () => {
  it("conta sem veículo não tem destino para os passos seguintes", () => {
    expect(firstSteps([], [])).toEqual({ vehicleId: null, intervalDone: false, lastDone: false, itemId: null });
  });
  it("veículo sem plano aponta para o primeiro veículo", () => {
    expect(firstSteps(["a", "b"], [])).toMatchObject({ vehicleId: "a", intervalDone: false, lastDone: false });
  });
  it("com intervalo, falta a última realização do mesmo item", () => {
    expect(firstSteps(["a", "b"], [row("b", "x", null, "2026-01-01"), row("b", "oleo", "i1", null)]))
      .toEqual({ vehicleId: "b", intervalDone: true, lastDone: false, itemId: "oleo" });
  });
  it("com o serviço registrado antes, falta só o intervalo daquele item", () => {
    expect(firstSteps(["a"], [row("a", "oleo", null, "2026-01-01")])).toEqual({ vehicleId: "a", intervalDone: false, lastDone: true, itemId: "oleo" });
  });
  it("só conta previsão de item acompanhado", () => {
    expect(hasForecast([{ is_enabled: false, status: "ok" }, { is_enabled: true, status: "needs_baseline" }])).toBe(false);
    expect(hasForecast([{ is_enabled: true, status: "overdue" }])).toBe(true);
  });
});
