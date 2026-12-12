import { describe, expect, it } from "vitest";
import { normalizePlate, vehicleSchema, validateUpload, safeFileName, dbErrorMessage } from "@/lib/validation";
import { parseMoneyToCents } from "@/lib/format";

const base = { vehicle_type: "truck", make_name: "Volvo", model_name: "FH", version_name: "", manufacture_year: "2020", model_year: "2021",
  engine: "", fuel: "diesel", transmission: "automated", category: "", plate: "abc-1d23", color: "", current_km: "350.000",
  weekly_km_avg: "2500", usage_type: "highway", severe_usage: "on", severe_conditions: [], notes: "" };

describe("validação de veículos (qualquer tipo)", () => {
  it("aceita caminhão com placa Mercosul e km com ponto", () => {
    const r = vehicleSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) { expect(r.data.plate).toBe("ABC1D23"); expect(r.data.current_km).toBe(350000); expect(r.data.severe_usage).toBe(true); }
  });
  it.each(["car", "motorcycle", "pickup", "van", "bus", "other"])("aceita tipo %s", (t) => {
    expect(vehicleSchema.safeParse({ ...base, vehicle_type: t }).success).toBe(true);
  });
  it("rejeita ano/modelo incoerente e placa inválida", () => {
    expect(vehicleSchema.safeParse({ ...base, model_year: "2019" }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, plate: "12AB" }).success).toBe(false);
    expect(normalizePlate("abc 1234")).toBe("ABC1234");
  });
});

describe("uploads e mensagens", () => {
  it("valida tipo e tamanho", () => {
    expect(validateUpload(new File(["x"], "a.pdf", { type: "application/pdf" }))).toBeNull();
    expect(validateUpload(new File(["x"], "a.exe", { type: "application/x-msdownload" }))).toMatch(/não permitido/);
    expect(safeFileName("Nota Fiscal nº 12 (ção).pdf")).toBe("Nota-Fiscal-n-12-cao-.pdf");
  });
  it("traduz erros do banco", () => {
    expect(dbErrorMessage("PLAN_VEHICLE_LIMIT: ...")).toMatch(/limite de veículos/);
    expect(parseMoneyToCents("R$ 1.234,56")).toBe(123456);
    expect(parseMoneyToCents("90")).toBe(9000);
  });
});
