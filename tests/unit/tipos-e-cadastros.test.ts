import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidCnpj, maskCep, maskCnpj, maskPhone } from "@/lib/br-forms";
import { checklistFor } from "@/lib/checklist";
import { deadlineKindsFor } from "@/lib/deadlines";
import { parseHours } from "@/lib/form-numbers";
import { workshopChecklist } from "@/lib/labels";
import { lookupCep, lookupCnpj, titleCase } from "@/lib/lookup";
import { catalogAppliesTo } from "@/lib/maintenance/service";
import { formatUsage, relativeUsage, usageCopy, vehicleIdText } from "@/lib/usage";
import { redactPersonal } from "@/lib/ai/redact";
import { dbErrorMessage, specsSchema, vehicleSchema } from "@/lib/validation";
import { vehicleName } from "@/lib/vehicle-name";
import { suggestMakes, suggestModels } from "@/lib/vehicle-suggestions";

vi.mock("server-only", () => ({}));
const base = { make_name: "Sea-Doo", model_name: "GTI", version_name: null, manufacture_year: null, model_year: null, engine: null, transmission: null, category: null, color: null, severe_usage: null, notes: null, plate: null, hull_registration: null, fuel: "gasoline", usage_type: "mixed", severe_conditions: [] };

describe("jet ski e lancha", () => {
  it("contam horas de motor em textos e no cadastro", () => {
    expect(formatUsage(1250, "boat")).toBe("1.250 h");
    expect(relativeUsage(-12, "jetski")).toBe("passou 12 h");
    expect(usageCopy("boat").update).toBe("Atualizar horas");
    const ok = vehicleSchema.safeParse({ ...base, vehicle_type: "jetski", current_km: "120", weekly_km_avg: "3", plate: "ABC1D23", hull_registration: " 401-abc  12 " });
    expect(ok.data).toMatchObject({ current_km: 120, weekly_km_avg: 3, plate: null, hull_registration: "401-ABC 12" });
    const many = vehicleSchema.safeParse({ ...base, vehicle_type: "boat", current_km: "10", weekly_km_avg: "200" });
    expect(many.error?.issues[0]).toMatchObject({ path: ["weekly_km_avg"], message: expect.stringContaining("168") });
  });
  it("carro guarda placa e descarta inscrição", () => {
    const car = vehicleSchema.safeParse({ ...base, vehicle_type: "car", current_km: "45.000", weekly_km_avg: "", plate: "abc-1d23", hull_registration: "X123" });
    expect(car.data).toMatchObject({ current_km: 45000, plate: "ABC1D23", hull_registration: null });
  });
  it("horas quebradas são recusadas com explicação", () => expect(parseHours("12,5").error).toBeTruthy());
  it("mensagens do banco falam em horas", () => {
    expect(dbErrorMessage("KM_DECREASE", { type: "boat" })).toMatch(/horas/i);
    expect(dbErrorMessage("KM_DECREASE", { type: "car" })).not.toMatch(/horas/i);
  });
  it("identificação usa a inscrição", () => {
    expect(vehicleIdText({ plate: null, hull_registration: "401AB", vehicle_type: "boat" })).toBe("Inscrição 401AB");
    expect(vehicleName({ make_name: "Sea-Doo", model_name: "GTI", model_year: 2024, vehicle_type: "jetski" })).toBe("Sea-Doo GTI 2024 · sem inscrição");
    expect(vehicleName({ make_name: "Fiat", model_name: "Uno", plate: null })).toContain("sem placa");
  });
  it("checklist e prazos próprios", () => {
    const names = JSON.stringify([checklistFor("boat", "gasoline"), workshopChecklist("boat", "gasoline")]);
    expect(names).toMatch(/casco/i);
    expect(names).not.toMatch(/pneu/i);
    expect(deadlineKindsFor("boat")).toContain("vessel_registration");
    expect(deadlineKindsFor("car")).not.toContain("dpem");
  });
});

describe("elétricos", () => {
  const oil = { applies_to: null, energy: "combustion" as const }, pack = { applies_to: null, energy: "traction_battery" as const };
  it("não recebem item de motor a combustão, e híbrido recebe os dois", () => {
    expect(catalogAppliesTo(oil, { vehicle_type: "motorcycle", fuel: "electric" })).toBe(false);
    expect(catalogAppliesTo(pack, { vehicle_type: "motorcycle", fuel: "electric" })).toBe(true);
    expect([oil, pack].map((c) => catalogAppliesTo(c, { vehicle_type: "car", fuel: "hybrid" }))).toEqual([true, true]);
    expect(catalogAppliesTo(pack, { vehicle_type: "car", fuel: "flex" })).toBe(false);
  });
  it("especificações aceitam só os campos da tela", () => {
    expect(specsSchema.safeParse({ battery_capacity_kwh: "44,9" }).data).toMatchObject({ battery_capacity_kwh: 44.9, oil_capacity_l: null, electric_range_km: null });
  });
});

describe("cadastro mais rápido", () => {
  it("sugere modelos da marca e junta a base da equipe sem repetir", () => {
    const extra = [{ make: "fiat", model: "Uno", types: ["car" as const] }, { make: "Lada", model: "Niva", types: ["car" as const] }];
    expect(suggestMakes("car", extra)).toContain("Lada");
    expect(suggestMakes("car", extra).filter((m) => m.toLowerCase() === "fiat")).toHaveLength(1);
    expect(suggestMakes("boat", extra)).not.toContain("Lada");
    expect(suggestModels("car", " FIAT ", extra).filter((m) => m === "Uno")).toHaveLength(1);
    expect(suggestModels("motorcycle", "Fiat")).toEqual([]);
  });
  it("CNPJ com números ou com letras, com os dígitos conferidos", () => {
    expect(isValidCnpj("12.ABC.345/01DE-35")).toBe(true); // exemplo da Receita Federal
    expect(isValidCnpj("00.000.000/0001-91")).toBe(true);
    for (const bad of ["12.ABC.345/01DE-36", "00000000000000", "11.222.333/0001-82", "123"]) expect(isValidCnpj(bad)).toBe(false);
  });
  it("máscaras acompanham a digitação", () => {
    expect(maskCnpj("12abc34501de35")).toBe("12.ABC.345/01DE-35");
    expect(maskCnpj("123")).toBe("12.3");
    expect([maskCep("01310100"), maskCep("013")]).toEqual(["01310-100", "013"]);
    expect(["11912345678", "1133334444", "+55 11 91234-5678", "5511912345678", "11", "08001234567", "40041234"].map(maskPhone)).toEqual(["(11) 91234-5678", "(11) 3333-4444", "+55 11 91234-5678", "(11) 91234-5678", "11", "08001234567", "40041234"]);
  });
  it("nome da Receita sem caixa alta", () => expect(titleCase("RUA DAS FLORES E SILVA")).toBe("Rua das Flores e Silva"));
});

it("inscrição da embarcação sai do texto enviado à IA", () => {
  expect(redactPersonal("TIE 401-123456-7 e o motor falha em 4000 rpm")).toBe("[inscrição] e o motor falha em 4000 rpm");
  expect(redactPersonal("a 401M2024123456 falha", { ids: ["401M2024123456"] })).toBe("a [inscrição] falha");
  expect(redactPersonal("jet 401M2024 4000 rpm falha", { ids: ["401M2024"] })).toBe("jet [inscrição] 4000 rpm falha");
  expect(redactPersonal("tie o cabo solto")).toBe("tie o cabo solto");
});

describe("consulta de CEP e CNPJ", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number, body: unknown) => { const f = vi.fn(async () => new Response(JSON.stringify(body), { status })); vi.stubGlobal("fetch", f); return f; };
  it("CEP encontrado, inexistente, inválido e serviço fora do ar", async () => {
    const f = answer(200, { logradouro: "Avenida Paulista", bairro: "Bela Vista", localidade: "São Paulo", uf: "SP" });
    expect(await lookupCep("01310-100")).toEqual({ ok: true, data: { street: "Avenida Paulista", district: "Bela Vista", city: "São Paulo", state: "SP" } });
    expect(f).toHaveBeenCalledWith("https://viacep.com.br/ws/01310100/json/", expect.anything());
    answer(200, { erro: "true" });
    expect(await lookupCep("99999999")).toMatchObject({ ok: false, error: expect.stringContaining("não encontrado") });
    expect(await lookupCep("123")).toMatchObject({ ok: false });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("rede"); }));
    expect(await lookupCep("01310100")).toMatchObject({ ok: false, error: expect.stringContaining("à mão") });
  });
  it("CNPJ traz os dados públicos e número inválido nem sai do servidor", async () => {
    const f = answer(200, { razao_social: "OFICINA DO ZE LTDA", nome_fantasia: "", descricao_tipo_de_logradouro: "RUA", logradouro: "DAS FLORES", numero: "10", bairro: "CENTRO", municipio: "SAO PAULO", uf: "SP", cep: 1310100, ddd_telefone_1: "1133334444", email: null });
    expect(await lookupCnpj("00.000.000/0001-91")).toMatchObject({ ok: true, data: { name: "Oficina do Ze Ltda", street: "Rua das Flores", postal_code: "01310-100", phone: "(11) 3333-4444", email: "" } });
    answer(200, { razao_social: "JOAO DA SILVA 123.456.789-09", nome_fantasia: null, municipio: "X", uf: "SP" });
    expect(await lookupCnpj("00000000000191")).toMatchObject({ data: { name: "Joao da Silva", legal_name: "JOAO DA SILVA" } });
    f.mockClear();
    expect(await lookupCnpj("11.222.333/0001-82")).toMatchObject({ ok: false });
    expect(f).not.toHaveBeenCalled();
    answer(404, { message: "x" });
    expect(await lookupCnpj("00000000000191")).toMatchObject({ ok: false, error: expect.stringContaining("não encontrado") });
  });
});
