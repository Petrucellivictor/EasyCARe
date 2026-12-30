import { describe, expect, it } from "vitest";
import { brasiliaLocalToIso, formatDate, formatDateTime, isoDay, plural, isoToBrasiliaLocal, itemTotalCents } from "@/lib/format";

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

describe("dia civil em Brasília", () => {
  it("timestamp à noite continua no mesmo dia daqui", () => {
    expect(formatDate("2026-12-30T00:30:00+00:00")).toBe("29/12/2026"); // 21h30 do dia 29
    expect(formatDate("2026-12-30T02:59:59.999Z")).toBe("29/12/2026");
    expect(formatDate("2026-12-30T03:00:00Z")).toBe("30/12/2026"); // meia-noite daqui
    expect(isoDay("2026-12-30T02:59:59Z")).toBe("2026-12-29");
  });
  it("vira mês e ano pelo horário daqui", () => {
    expect(formatDate("2027-01-01T01:00:00Z")).toBe("31/12/2026");
    expect(formatDate("2028-03-01T02:00:00Z")).toBe("29/02/2028");
  });
  it("aceita o formato do Postgres e outros fusos", () => {
    expect(formatDate("2026-12-30 01:15:00+00")).toBe("29/12/2026");
    expect(formatDate("2026-12-29T23:30:00-03:00")).toBe("29/12/2026");
  });
  it("data pura não é deslocada", () => {
    for (const [iso, br] of [["2026-12-30", "30/12/2026"], ["2027-01-01", "01/01/2027"], ["2028-02-29", "29/02/2028"]]) {
      expect(formatDate(iso)).toBe(br);
      expect(isoDay(iso)).toBe(iso);
    }
  });
  it("vazio ou inválido vira travessão, não 'Invalid Date'", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("")).toBe("—");
    expect(formatDate("abc")).toBe("—");
    expect(isoDay(undefined)).toBeNull();
  });
});

describe("plural", () => {
  it("só 1 fica no singular", () => {
    expect([0, 1, 2].map((n) => plural(n, "veículo", "veículos"))).toEqual(["veículos", "veículo", "veículos"]);
  });
});

describe("itens de orçamento", () => {
  it("multiplica quantidade fracionada e arredonda", () => {
    expect(itemTotalCents({ quantity: "4.5", unit_price_cents: 3333 })).toBe(14999);
  });
});
