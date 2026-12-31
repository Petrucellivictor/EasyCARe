import { describe, expect, it } from "vitest";
import { numberErrors, parseKm, parseMoney, parseQuantity, parseWhole } from "@/lib/form-numbers";
import { listingSchema } from "@/lib/listings";

describe("números digitados em formulário", () => {
  it.each([["R$ 1.234,56", 123456], ["1234,56", 123456], ["1234.56", 123456], ["1.234", 123400], ["90", 9000], ["0,00", 0], ["R$90,5", 9050], ["100,", 10000]])("dinheiro %s", (raw, cents) => {
    expect(parseMoney(raw)).toEqual({ value: cents });
  });
  it.each(["a combinar", "-100", "R$ -100", "-R$ 100", "10 a 20", "1.2.3", "12,345", "1e5", "100 reais", "99999999999"])("dinheiro recusado: %s", (raw) => {
    expect(parseMoney(raw)).toEqual({ value: null, error: expect.any(String) });
  });
  it("vazio não é inválido", () => {
    expect(parseMoney("  ")).toEqual({ value: null });
    expect(parseMoney(null)).toEqual({ value: null });
    expect(parseMoney("", { required: "Informe." }).error).toBe("Informe.");
  });
  it("km, quantidade e inteiro", () => {
    expect(parseKm("45.000 km")).toEqual({ value: 45000 });
    for (const v of ["-45000", "45,5", "45.000,5", "abc", "5000001"]) expect(parseKm(v).error).toBeTruthy();
    expect(parseKm("0", { min: 1 }).error).toMatch(/maior que zero/);
    expect(parseQuantity("0.500", { max: 10, decimals: 3 })).toEqual({ value: 0.5 });
    expect(parseQuantity("40,123", { max: 2000, decimals: 3 })).toEqual({ value: 40.123 });
    for (const v of ["0", "-1", "dois", "11"]) expect(parseQuantity(v, { max: 10 }).error).toBeTruthy();
    expect(parseWhole("241", { max: 240, invalid: "x" }).error).toBe("x");
  });
  it("junta os erros por campo", () => {
    expect(numberErrors({ a: { value: 1 } })).toBeNull();
    expect(numberErrors({ a: { value: null, error: "ruim" }, b: { value: 1 } })?.fieldErrors).toEqual({ a: "ruim" });
  });
  it("preço do anúncio", () => {
    const base = { title: "Onix 2021", condition: "good", city: "Campinas", state: "SP", contact_name: "Ana", contact_email: "a@b.com" };
    const msg = (price_cents: string) => listingSchema.safeParse({ ...base, price_cents }).error?.issues.find((i) => i.path[0] === "price_cents")?.message;
    expect(msg("a combinar")).toMatch(/Valor inválido/);
    expect(msg("-65.900")).toMatch(/negativo/);
    expect(msg("")).toMatch(/Informe o preço/);
    expect(msg("50")).toMatch(/mínimo/);
    expect(msg("65.900,00")).toBeUndefined();
  });
});
