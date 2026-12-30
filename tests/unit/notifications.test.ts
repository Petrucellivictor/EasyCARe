import { describe, expect, it } from "vitest";
import { computeForecast, type IntervalRule } from "@/lib/maintenance/engine";
import { buildMaintenanceMessage, dedupeKey, notificationTrigger } from "@/lib/maintenance/notifications";

const timeOnly: IntervalRule = { scope: "vehicle", kmInterval: null, monthsInterval: 12, sourceType: "user_defined", confidence: "medium" };
const kmOnly: IntervalRule = { scope: "vehicle", kmInterval: 10_000, monthsInterval: null, sourceType: "user_defined", confidence: "medium" };
const base = { date: "2026-01-01", km: 0, recordId: "r1" };
const forecastAt = (today: string) =>
  computeForecast({ today, interval: timeOnly, baseline: base, usage: { currentKm: 0, currentKmUpdatedAt: today, weeklyKmAvg: null, severeUsage: false } });

describe("gatilhos de notificação por tempo", () => {
  it.each([
    ["2026-11-20", null], // 42 dias: nenhum
    ["2026-12-02", "d30"],
    ["2026-12-12", "d20"],
    ["2026-12-17", "d15"],
    ["2026-12-25", "d7"],
    ["2026-12-31", "d1"],
    ["2027-01-01", "d0"],
    ["2027-01-02", "overdue:0"],
    ["2027-01-09", "overdue:1"],
  ])("em %s → %s", (today, code) => {
    expect(notificationTrigger(forecastAt(today))?.code ?? null).toBe(code);
  });
  it("entre 16 e 20 dias permanece na mesma faixa (sem duplicar)", () => {
    expect(notificationTrigger(forecastAt("2026-12-13"))?.code).toBe("d20");
    expect(notificationTrigger(forecastAt("2026-12-16"))?.code).toBe("d20");
  });
});

describe("gatilhos por quilometragem", () => {
  it("faltando 800 km dispara a faixa de 1000 km com mensagem preventiva", () => {
    const f = computeForecast({
      today: "2026-02-01", interval: kmOnly, baseline: { date: "2026-01-01", km: 50_000, recordId: "r" },
      usage: { currentKm: 59_200, currentKmUpdatedAt: "2026-02-01", weeklyKmAvg: null, severeUsage: false },
    });
    const t = notificationTrigger(f)!;
    expect(t.code).toBe("km1000");
    const msg = buildMaintenanceMessage({ serviceName: "Troca de óleo do motor", vehicleLabel: "Onix", forecast: f, trigger: t });
    expect(msg.title).toContain("preventiva");
    expect(msg.body).toContain("Faltam aproximadamente 800 km");
  });
});

describe("deduplicação", () => {
  it("a chave combina usuário, agenda, ciclo e gatilho", () => {
    const f = forecastAt("2026-12-17");
    const a = dedupeKey("u1", "s1", f.cycleKey!, "d15");
    expect(a).toBe(dedupeKey("u1", "s1", f.cycleKey!, "d15"));
    expect(a).not.toBe(dedupeKey("u1", "s1", "outro-ciclo", "d15"));
  });
  it("sem ciclo configurado não há notificação", () => {
    const f = computeForecast({ today: "2026-01-01", interval: null, baseline: null, usage: { currentKm: 0, currentKmUpdatedAt: "2026-01-01", weeklyKmAvg: null, severeUsage: false } });
    expect(notificationTrigger(f)).toBeNull();
  });
});
