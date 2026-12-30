import { describe, expect, it } from "vitest";
import { checklistFor, checklistResult, isCheckStatus } from "@/lib/checklist";

describe("checklistFor", () => {
  it("adapta os itens ao tipo de veículo", () => {
    const moto = checklistFor("motorcycle").map((i) => i.key);
    expect(moto).toContain("corrente");
    expect(moto).not.toContain("estepe");
    const truck = checklistFor("truck").map((i) => i.key);
    expect(truck).toEqual(expect.arrayContaining(["tacografo", "extintor", "ar_freio", "carga"]));
    expect(checklistFor("car").map((i) => i.key)).not.toContain("tacografo");
  });
  it("não repete chaves", () => {
    for (const t of ["car", "motorcycle", "pickup", "van", "truck", "bus", "other"] as const) {
      const keys = checklistFor(t).map((i) => i.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe("checklistResult", () => {
  it("calcula como o banco", () => {
    expect(checklistResult(["ok", "na"])).toBe("ok");
    expect(checklistResult(["ok", "attention"])).toBe("attention");
    expect(checklistResult(["attention", "fail"])).toBe("blocked");
    expect(checklistResult(["na"])).toBeNull();
  });
  it("reconhece status válidos", () => {
    expect(isCheckStatus("fail")).toBe(true);
    expect(isCheckStatus("talvez")).toBe(false);
  });
});
