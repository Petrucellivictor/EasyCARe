import { describe, expect, it } from "vitest";
import {
  computeForecast, computeHealthIndex, resolveBaseline, resolveInterval, worstStatus,
  type IntervalRule, type UsageProfile,
} from "@/lib/maintenance/engine";
import { addMonths } from "@/lib/maintenance/dates";

const oil: IntervalRule = {
  scope: "version", kmInterval: 10_000, monthsInterval: 12,
  sourceType: "manufacturer_manual", sourceReference: "Manual p. 10", confidence: "high",
};
const usage = (o: Partial<UsageProfile> = {}): UsageProfile => ({
  currentKm: 50_000, currentKmUpdatedAt: "2026-01-01", weeklyKmAvg: 400, severeUsage: false, ...o,
});

describe("datas", () => {
  it("soma meses com ajuste de fim de mês", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-03-15", 12)).toBe("2027-03-15");
  });
});

describe("motor de manutenção — exemplo da especificação (10.000 km ou 12 meses, 400 km/semana)", () => {
  const f = computeForecast({
    today: "2026-01-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 }, usage: usage(),
  });
  it("calcula intervalos e média diária", () => {
    expect(f.effectiveKmInterval).toBe(10_000);
    expect(f.effectiveMonthsInterval).toBe(12);
    expect(f.avgDailyKm).toBeCloseTo(400 / 7);
    expect(f.dueKm).toBe(60_000);
    expect(f.dueDateByTime).toBe("2027-01-01");
  });
  it("estima a chegada aos 10.000 km em 175 dias (25 semanas)", () => {
    expect(f.estimatedDateByKm).toBe("2026-06-25");
  });
  it("leitura feita às 21h30 conta no dia de Brasília, não no seguinte", () => {
    const at = (currentKmUpdatedAt: string) => computeForecast({
      today: "2026-01-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 }, usage: usage({ currentKmUpdatedAt }),
    }).estimatedDueDate;
    expect(at("2026-01-02T00:30:00+00:00")).toBe(at("2026-01-01"));
    expect(at("2026-01-01T12:00:00.123+00:00")).toBe(at("2026-01-01"));
  });
  it("vence por quilometragem, pois ocorre antes dos 12 meses", () => {
    expect(f.dueBy).toBe("km");
    expect(f.estimatedDueDate).toBe("2026-06-25");
    expect(f.remainingDays).toBe(175);
    expect(f.status).toBe("ok");
  });
});

describe("motor — tempo vence primeiro", () => {
  it("uso baixo (50 km/semana) faz vencer por tempo", () => {
    const f = computeForecast({
      today: "2026-01-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 },
      usage: usage({ weeklyKmAvg: 50 }),
    });
    expect(f.dueBy).toBe("time");
    expect(f.estimatedDueDate).toBe("2027-01-01");
    expect(f.remainingDays).toBe(365);
  });
  it("sem média semanal, considera apenas o tempo para a data", () => {
    const f = computeForecast({
      today: "2026-01-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 },
      usage: usage({ weeklyKmAvg: null }),
    });
    expect(f.dueBy).toBe("time");
    expect(f.remainingKm).toBe(10_000);
  });
  it("fica vencida após 12 meses mesmo sem atingir a km", () => {
    const f = computeForecast({
      today: "2027-01-10", interval: oil, baseline: { date: "2026-01-01", km: 50_000 },
      usage: usage({ currentKm: 52_000, currentKmUpdatedAt: "2027-01-10", weeklyKmAvg: 40 }),
    });
    expect(f.status).toBe("overdue");
    expect(f.dueBy).toBe("time");
    expect(f.remainingDays).toBe(-9);
  });
});

describe("motor — quilometragem vence primeiro", () => {
  it("leitura do odômetro acima do limite marca vencida por km", () => {
    const f = computeForecast({
      today: "2026-05-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 },
      usage: usage({ currentKm: 60_500, currentKmUpdatedAt: "2026-05-01" }),
    });
    expect(f.status).toBe("overdue");
    expect(f.dueBy).toBe("km");
    expect(f.remainingKm).toBe(-500);
  });
  it("projeta a km pela média desde a última leitura", () => {
    const f = computeForecast({
      today: "2026-03-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 },
      usage: usage({ currentKm: 50_000, currentKmUpdatedAt: "2026-01-01" }),
    });
    expect(f.kmIsEstimated).toBe(true);
    expect(f.estimatedCurrentKm).toBe(50_000 + Math.round((400 / 7) * 59));
  });
});

describe("motor — faixas de status (cores)", () => {
  const at = (today: string) =>
    computeForecast({
      today, interval: { ...oil, kmInterval: null }, baseline: { date: "2026-01-01", km: 0 },
      usage: usage({ currentKm: 0, weeklyKmAvg: null }),
    }).status;
  it("verde, azul, amarelo, laranja, vermelho", () => {
    expect(at("2026-09-01")).toBe("ok"); // > 60 dias
    expect(at("2026-11-15")).toBe("scheduled"); // 47 dias
    expect(at("2026-12-10")).toBe("soon"); // 22 dias
    expect(at("2026-12-28")).toBe("urgent"); // 4 dias
    expect(at("2027-01-01")).toBe("urgent"); // dia do vencimento
    expect(at("2027-01-02")).toBe("overdue");
  });
  it("faixa por km: faltando 800 km de 10.000 fica amarelo", () => {
    const f = computeForecast({
      today: "2026-02-01", interval: { ...oil, monthsInterval: null }, baseline: { date: "2026-01-01", km: 50_000 },
      usage: usage({ currentKm: 59_200, currentKmUpdatedAt: "2026-02-01", weeklyKmAvg: null }),
    });
    expect(f.remainingKm).toBe(800);
    expect(f.status).toBe("soon");
  });
  it("agendamento confirmado marca como programada (azul)", () => {
    const f = computeForecast({
      today: "2026-01-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 }, usage: usage(), hasAppointment: true,
    });
    expect(f.status).toBe("scheduled");
  });
});

describe("motor — dados ausentes não são inventados", () => {
  it("sem intervalo: não configurada", () => {
    const f = computeForecast({ today: "2026-01-01", interval: null, baseline: null, usage: usage() });
    expect(f.status).toBe("not_configured");
    expect(f.dueKm).toBeNull();
  });
  it("sem última realização: pede linha de base", () => {
    const f = computeForecast({ today: "2026-01-01", interval: oil, baseline: null, usage: usage() });
    expect(f.status).toBe("needs_baseline");
    expect(f.estimatedDueDate).toBeNull();
  });
  it("uso severo aplica intervalo severo somente quando definido pelo fabricante", () => {
    const rule = { ...oil, severeKmInterval: 5_000, severeMonthsInterval: 6 };
    const f = computeForecast({
      today: "2026-01-01", interval: rule, baseline: { date: "2026-01-01", km: 50_000 }, usage: usage({ severeUsage: true }),
    });
    expect(f.usedSevereInterval).toBe(true);
    expect(f.dueKm).toBe(55_000);
    const g = computeForecast({
      today: "2026-01-01", interval: oil, baseline: { date: "2026-01-01", km: 50_000 }, usage: usage({ severeUsage: true }),
    });
    expect(g.usedSevereInterval).toBe(false);
    expect(g.dueKm).toBe(60_000);
  });
});

describe("atualização inteligente do ciclo", () => {
  const records = [
    { id: "r1", performedAt: "2025-01-10", km: 40_000, catalogIds: ["oil", "filter"], voided: false },
    { id: "r2", performedAt: "2026-01-01", km: 50_000, catalogIds: ["oil"], voided: false },
    { id: "r3", performedAt: "2026-03-01", km: 52_000, catalogIds: ["oil"], voided: true },
  ];
  it("usa o registro válido mais recente e ignora anulados", () => {
    expect(resolveBaseline(records, "oil")).toEqual({ date: "2026-01-01", km: 50_000, recordId: "r2" });
    expect(resolveBaseline(records, "filter")?.recordId).toBe("r1");
    expect(resolveBaseline(records, "brakes")).toBeNull();
  });
  it("novo registro reinicia o ciclo (nova chave de ciclo)", () => {
    const before = computeForecast({ today: "2026-02-01", interval: oil, baseline: resolveBaseline(records.slice(0, 1), "oil"), usage: usage() });
    const after = computeForecast({ today: "2026-02-01", interval: oil, baseline: resolveBaseline(records, "oil"), usage: usage() });
    expect(before.cycleKey).not.toBe(after.cycleKey);
    expect(after.dueKm).toBe(60_000);
  });
});

describe("resolução de intervalo", () => {
  it("prioriza veículo > versão > modelo e depois confiabilidade", () => {
    const model: IntervalRule = { ...oil, scope: "model", kmInterval: 7_000 };
    const vLow: IntervalRule = { ...oil, scope: "version", confidence: "low", kmInterval: 8_000 };
    const veh: IntervalRule = { ...oil, scope: "vehicle", sourceType: "user_defined", confidence: "medium", kmInterval: 5_000 };
    expect(resolveInterval([model, vLow, oil])?.kmInterval).toBe(10_000);
    expect(resolveInterval([model, vLow, oil, veh])?.kmInterval).toBe(5_000);
    expect(resolveInterval([])).toBeNull();
  });
});

describe("indicador de saúde preventiva", () => {
  it("penaliza pendências e ignora itens não configurados", () => {
    expect(computeHealthIndex(["not_configured"]).score).toBeNull();
    expect(computeHealthIndex(["ok", "ok"]).score).toBe(100);
    expect(computeHealthIndex(["ok", "overdue", "urgent"]).score).toBe(65);
    expect(worstStatus(["ok", "soon", "scheduled"])).toBe("soon");
  });
});
