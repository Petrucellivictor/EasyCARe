import { describe, expect, it } from "vitest";
import { historyInsights, parseSharedReport, shareLinkState, type SharedRecord } from "@/lib/share";

const rec = (performed_at: string, km: number, extra: Partial<SharedRecord> = {}): SharedRecord => ({
  performed_at, km, title: "Serviço", performer_type: "workshop", provider_name: null, via_workshop_order: false,
  total_cost_cents: 10000, items: [], parts: [], ...extra,
});

describe("historyInsights", () => {
  it("resume volume, origem e período", () => {
    const i = historyInsights([rec("2025-06-01", 20000, { via_workshop_order: true }), rec("2024-01-10", 5000, { performer_type: "self" })], true);
    expect(i).toMatchObject({ services: 2, byWorkshop: 1, viaPlatform: 1, firstDate: "2024-01-10", lastDate: "2025-06-01", kmConsistent: true, totalCents: 20000 });
  });
  it("aponta km que diminui com o tempo", () => {
    const i = historyInsights([rec("2024-01-10", 30000), rec("2024-06-10", 25000), rec("2025-01-01", 40000)], false);
    expect(i.kmConsistent).toBe(false);
    expect(i.kmIssues).toBe(1);
    expect(i.totalCents).toBeNull();
  });
  it("lida com histórico vazio", () => {
    expect(historyInsights([], true)).toMatchObject({ services: 0, firstDate: null, kmConsistent: true, totalCents: 0 });
  });
});

describe("parseSharedReport", () => {
  it("aceita link encerrado e recusa formato estranho", () => {
    expect(parseSharedReport({ status: "revoked" })).toEqual({ status: "revoked" });
    expect(parseSharedReport({ status: "ok" })).toEqual({ status: "not_found" });
    expect(parseSharedReport(null)).toEqual({ status: "not_found" });
  });
});

describe("shareLinkState", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  it("classifica ativo, expirado e revogado", () => {
    expect(shareLinkState({ revoked_at: null, expires_at: "2026-12-20T00:00:00Z" }, now)).toBe("active");
    expect(shareLinkState({ revoked_at: null, expires_at: "2026-12-01T00:00:00Z" }, now)).toBe("expired");
    expect(shareLinkState({ revoked_at: "2026-12-02T00:00:00Z", expires_at: "2026-12-20T00:00:00Z" }, now)).toBe("revoked");
  });
});
