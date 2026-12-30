import { describe, expect, it } from "vitest";
import { availability, filterFleet, kpiView, rowStatus, type FleetRow } from "@/lib/fleet/dashboard";
import { licenseDedupeKey, licenseMessage, licenseState, licenseTrigger } from "@/lib/fleet/license";
import { csvCell, csvDay, toCsv } from "@/lib/fleet/csv";
import { auditChanges, describeAudit, type AuditRow } from "@/lib/fleet/audit";
import { hasFeature } from "@/lib/fleet/features";

const row = (o: Partial<FleetRow>): FleetRow => ({
  id: crypto.randomUUID(), vehicle_type: "truck", make_name: "Volvo", model_name: "FH", model_year: 2020, plate: "ABC1D23", current_km: 1000, km_updated_at: "2026-01-01",
  overdue: 0, urgent: 0, soon: 0, scheduled: 0, ok: 0, needs_baseline: 0, next_name: null, next_status: null, next_date: null, next_days: null, next_km: null,
  driver_id: null, driver_name: null, in_workshop: false, workshop_status: null, check_result: null, check_at: null, maintenance_cents: 0, fuel_cents: 0,
  tracked_km: null, tracked_since: null, tracked_cents: 0, cost_per_km_cents: null, ...o,
});

describe("painel da frota", () => {
  it("usa o pior estado do veículo", () => {
    expect(rowStatus(row({ overdue: 1, ok: 9 }))).toBe("overdue");
    expect(rowStatus(row({ ok: 1 }))).toBe("ok");
    expect(rowStatus(row({}))).toBe("not_configured");
  });
  it("oficina prevalece sobre checklist reprovado", () => {
    expect(availability(row({ in_workshop: true, check_result: "blocked" }))).toBe("workshop");
    expect(availability(row({ check_result: "blocked" }))).toBe("blocked");
    expect(availability(row({ check_result: "attention" }))).toBe("available");
  });
  const rows = [row({ model_name: "Título", plate: "XYZ9A88", ok: 1 }), row({ model_name: "FH", overdue: 2, driver_id: "d1", driver_name: "João" }), row({ model_name: "Moto", vehicle_type: "motorcycle", urgent: 1, cost_per_km_cents: 80 })];
  it("filtra por texto sem acento, placa com hífen, motorista, tipo e estado", () => {
    expect(filterFleet(rows, { q: "titulo" })).toHaveLength(1);
    expect(filterFleet(rows, { q: "xyz-9a88" })).toHaveLength(1);
    expect(filterFleet(rows, { q: "joao" })).toHaveLength(1);
    expect(filterFleet(rows, { driver: "none" })).toHaveLength(2);
    expect(filterFleet(rows, { type: "motorcycle" })).toHaveLength(1);
    expect(filterFleet(rows, { status: "overdue" })).toHaveLength(1);
    expect(filterFleet(rows, { q: "---" })).toHaveLength(0);
  });
  it("ordena por prioridade e por custo por km, com sem dados no fim", () => {
    expect(filterFleet(rows, {}).map((r) => rowStatus(r))).toEqual(["overdue", "urgent", "ok"]);
    expect(filterFleet(rows, { sort: "cost_km" })[0].model_name).toBe("Moto");
  });
  it("não mostra indicador com amostra pequena", () => {
    const k = { services: 4, plan_services: 4, cycles: 5, on_time: 4, cost_km: 0, cost_cents: 0, cost_vehicles: 0 };
    expect(kpiView(k)).toEqual({ onTime: { value: 0.8, sample: 5, needed: 5 }, plan: { value: null, sample: 4, needed: 5 }, costPerKmCents: null });
  });
  it("recurso ausente no plano é não", () => {
    expect(hasFeature({ features: { api: true } }, "api")).toBe(true);
    expect(hasFeature({ features: {} }, "api")).toBe(false);
    expect(hasFeature(null, "api")).toBe(false);
  });
});

describe("CNH", () => {
  it("avisa em 30, 7 e 0 dias, uma vez por janela", () => {
    expect([31, 30, 8, 7, 1, 0, -40].map(licenseTrigger)).toEqual([null, "d30", "d30", "d7", "d7", "d0", "d0"]);
    expect(licenseState("2026-12-29", "2026-12-30")).toEqual({ state: "expired", days: -1 });
  });
  it("renovar muda a chave", () => {
    expect(licenseDedupeKey("u", "o", "d", "2027-01-01", "d7")).not.toBe(licenseDedupeKey("u", "o", "d", "2032-01-01", "d7"));
  });
  it("fala com a própria pessoa ou com o gestor", () => {
    expect(licenseMessage({ driverName: "Ana", own: true, expiresOn: "2027-01-01", days: 7 }).title).toBe("Sua CNH vence em 7 dias");
    expect(licenseMessage({ driverName: "Ana", own: false, expiresOn: "2027-01-01", days: -1 }).body).toContain("A CNH de Ana venceu em 01/01/2027");
  });
});

describe("CSV", () => {
  it("timestamp vira o dia em Brasília", () => {
    expect(csvDay("2026-05-11T01:30:00+00:00")).toBe("2026-05-10");
    expect(csvDay(null)).toBe("");
  });
  it("escapa aspas e neutraliza fórmulas, mas mantém negativos", () => {
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell("=SOMA(A1)")).toBe(`"'=SOMA(A1)"`);
    expect(csvCell("-12,50")).toBe('"-12,50"');
    expect(toCsv(["A", "B"], [[1, null]])).toBe('\uFEFF"A";"B"\r\n"1";""');
  });
});

describe("auditoria em português", () => {
  const a = (o: Partial<AuditRow>): AuditRow => ({ id: 1, created_at: "", actor_id: null, actor_name: null, action: "insert", entity_type: "vehicles", entity_id: null, subject: null, vehicle_label: "Fiat Strada", metadata: {}, ...o });
  it("descreve as ações principais", () => {
    expect(describeAudit(a({}))).toBe("Cadastrou Fiat Strada");
    expect(describeAudit(a({ action: "update", metadata: { changed: { current_km: 10, current_km_updated_at: "x" } } }))).toBe("Atualizou a quilometragem do Fiat Strada");
    expect(describeAudit(a({ entity_type: "maintenance_records", subject: "Troca de óleo", action: "update", metadata: { changed: { voided_at: "x" } } }))).toBe("Anulou a manutenção “Troca de óleo” do Fiat Strada");
    expect(describeAudit(a({ entity_type: "tabela_nova" }))).toBe("Criou um registro");
  });
  it("nunca mostra campos desconhecidos", () => {
    expect(auditChanges({ changed: { token_hash: "segredo", role: "driver" } })).toEqual(["papel: Motorista"]);
    expect(auditChanges({ changed: { token_hash: "segredo" } })).toEqual(["outros dados internos"]);
  });
});
