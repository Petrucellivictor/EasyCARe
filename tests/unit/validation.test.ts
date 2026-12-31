import { describe, expect, it } from "vitest";
import { normalizePlate, vehicleSchema, validateUpload, safeFileName, dbErrorMessage, intervalSchema, specsSchema } from "@/lib/validation";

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

describe("números dos esquemas", () => {
  const km = (current_km: string) => vehicleSchema.safeParse({ ...base, current_km });
  it("km com casa decimal, espaço ou texto é erro, nunca outro número", () => {
    for (const v of ["10.5", " ", "", "-10", "abc", "45,5"]) expect(km(v).error?.issues[0].path, v).toEqual(["current_km"]);
    expect(km("0").data?.current_km).toBe(0);
    expect(vehicleSchema.safeParse({ ...base, weekly_km_avg: "1.5" }).success).toBe(false);
    expect(vehicleSchema.safeParse({ ...base, weekly_km_avg: " " }).data?.weekly_km_avg).toBeNull();
  });
  it("intervalos e capacidade de óleo", () => {
    const i = (km_interval: string, months_interval: string) => intervalSchema.safeParse({ km_interval, months_interval, severe_km_interval: null, severe_months_interval: null, technical_notes: null });
    expect(i("10.000", "12").data).toMatchObject({ km_interval: 10000, months_interval: 12 });
    expect(i("", "1.5").error?.issues[0].message).toBe("Intervalo em meses inválido.");
    expect(i("10.5", "").success).toBe(false);
    expect(i("0", "").success).toBe(false);
    expect(specsSchema.safeParse({ oil_capacity_l: "3,5" }).data?.oil_capacity_l).toBe(3.5);
    expect(specsSchema.safeParse({ oil_capacity_l: "muito" }).success).toBe(false);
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
  });
  it("km menor que a última: quem não corrige chama o gestor", () => {
    expect(dbErrorMessage("KM_DECREASE: x")).toBe("A quilometragem informada é menor que a última registrada.");
    expect(dbErrorMessage("KM_DECREASE: x", { canCorrectKm: false })).toMatch(/peça ao gestor da conta/);
    expect(dbErrorMessage("KM_DECREASE: x", { canCorrectKm: true })).toMatch(/use Corrigir quilometragem/);
    expect(dbErrorMessage("KM_IMPLAUSIBLE: x", { canCorrectKm: false })).toMatch(/peça ao gestor da conta/);
    expect(dbErrorMessage("KM_IMPLAUSIBLE_WORKSHOP", { canCorrectKm: false })).toMatch(/peça ao cliente/);
  });
});
