import { describe, expect, it } from "vitest";
import { brasiliaLocalToIso, formatDateTime, isoToBrasiliaLocal, itemTotalCents } from "@/lib/format";

describe("datas no horário de Brasília", () => {
  it("converte datetime-local para UTC (−03:00)", () => {
    expect(brasiliaLocalToIso("2026-12-10T08:30")).toBe("2026-12-10T11:30:00.000Z");
  });
  it("rejeita entradas inválidas", () => {
    expect(brasiliaLocalToIso("")).toBeNull();
    expect(brasiliaLocalToIso("10/12/2026 08:30")).toBeNull();
    expect(brasiliaLocalToIso(null)).toBeNull();
  });
  it("ida e volta preserva o horário local", () => {
    expect(isoToBrasiliaLocal("2026-12-10T11:30:00.000Z")).toBe("2026-12-10T08:30");
  });
  it("formata no fuso de Brasília", () => {
    expect(formatDateTime("2026-12-10T02:00:00Z")).toMatch(/09\/12\/2026.*23:00/);
  });
});

describe("itens de orçamento", () => {
  it("multiplica quantidade fracionada e arredonda", () => {
    expect(itemTotalCents({ quantity: "4.5", unit_price_cents: 3333 })).toBe(14999);
  });
});
