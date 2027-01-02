import { describe, expect, it } from "vitest";
import { computeForecast } from "@/lib/maintenance/engine";
import { leadingAfter, statusAfter, travelDays } from "@/lib/maintenance/travel";

const day = (n: number) => new Date(Date.UTC(2027, 0, 10 + n, 15)).toISOString().slice(0, 10);
const at = (km: number, n: number, weekly: number | null) => computeForecast({
  today: day(n), interval: { kmInterval: 10000, monthsInterval: null } as Parameters<typeof computeForecast>[0]["interval"],
  baseline: { recordId: null, km: 40000, date: "2026-10-01" } as Parameters<typeof computeForecast>[0]["baseline"],
  usage: { currentKm: km, currentKmUpdatedAt: `${day(n)}T15:00:00Z`, weeklyKmAvg: weekly, severeUsage: false } as Parameters<typeof computeForecast>[0]["usage"],
});

describe("viagem no tempo", () => {
  it("chega à mesma situação que o motor de previsão daria naquele dia e km", () => {
    const now = at(45000, 0, 350), item = { status: now.status, remaining_km: now.remainingKm, remaining_days: now.remainingDays, interval: 10000, due_by: now.dueBy };
    for (const ahead of [350, 1750, 3500, 4200, 4900, 5600]) {
      const days = travelDays(ahead, 350) as number;
      expect(statusAfter(item, ahead, 350), `+${ahead} km`).toBe(at(45000 + ahead, days, 350).status);
    }
  });
  it("sem média semanal anda só a quilometragem e não inventa dias", () => {
    expect(travelDays(1000, null)).toBeNull();
    expect(statusAfter({ status: "ok", remaining_km: null, remaining_days: 90, interval: null, due_by: null }, 15000, null)).toBe("ok");
    expect(statusAfter({ status: "ok", remaining_km: 5000, remaining_days: null, interval: 10000, due_by: null }, 5001, null)).toBe("overdue");
  });
  it("mostra o limite que vence antes, e troca só quando o outro passa primeiro", () => {
    const item = { status: "urgent" as const, remaining_km: 5000, remaining_days: 7, interval: 10000, due_by: "time" as const };
    expect(leadingAfter(item, 250, 350)).toEqual({ by: "time", left: 2 }); // antes dizia "em 4.750 km"
    expect(leadingAfter(item, 500, 350)).toEqual({ by: "time", left: -3 });
    expect(leadingAfter({ ...item, remaining_days: 400 }, 5100, null)).toEqual({ by: "km", left: -100 });
    expect(leadingAfter({ ...item, due_by: "km" }, 250, 3500)).toEqual({ by: "km", left: 4750 });
    expect(leadingAfter({ ...item, remaining_km: null }, 250, null)).toEqual({ by: "time", left: 7 });
  });
  it("item sem plano continua sem situação, e nada melhora ao andar", () => {
    expect(statusAfter({ status: "not_configured", remaining_km: null, remaining_days: null, interval: null, due_by: null }, 9000, 300)).toBe("not_configured");
    expect(statusAfter({ status: "scheduled", remaining_km: 9000, remaining_days: null, interval: 10000, due_by: null }, 100, null)).toBe("scheduled");
  });
});
