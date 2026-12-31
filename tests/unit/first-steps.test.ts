import { describe, expect, it } from "vitest";
import { firstSteps, hasForecast, planGap, planGapHref } from "@/components/dashboard/first-steps";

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
  it("separa falta de intervalo e falta da última realização", () => {
    const item = (catalog_id: string, status: "ok" | "needs_baseline" | "not_configured", is_enabled = true) => ({ catalog_id, status, is_enabled, maintenance_catalog: { name: "Óleo" } });
    expect(planGap([])).toEqual({ missing: "interval" });
    expect(planGap([item("a", "not_configured"), item("b", "needs_baseline", false)])).toEqual({ missing: "interval" });
    const last = planGap([item("a", "not_configured"), item("b", "needs_baseline")]);
    expect(last).toEqual({ missing: "last", itemId: "b", itemName: "Óleo" });
    expect(planGapHref("v", last!)).toBe("/app/veiculos/v/registrar?item=b");
    expect(planGap([item("a", "ok"), item("b", "needs_baseline")])).toBeNull();
  });
  it("só conta previsão de item acompanhado", () => {
    expect(hasForecast([{ is_enabled: false, status: "ok" }, { is_enabled: true, status: "needs_baseline" }])).toBe(false);
    expect(hasForecast([{ is_enabled: true, status: "overdue" }])).toBe(true);
  });
});
