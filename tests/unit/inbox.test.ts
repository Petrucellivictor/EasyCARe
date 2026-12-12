import { describe, expect, it } from "vitest";
import { formatHours, medianResponseHours, waitLabel, waitLevel } from "@/lib/inbox";

const now = new Date("2026-12-12T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

describe("waitLevel / waitLabel", () => {
  it("classifica pelo tempo de espera", () => {
    expect(waitLevel(ago(1), now)).toBe("fresh");
    expect(waitLevel(ago(5), now)).toBe("waiting");
    expect(waitLevel(ago(30), now)).toBe("late");
  });
  it("escreve o tempo em português", () => {
    expect(waitLabel(ago(0.25), now)).toBe("há 15 min");
    expect(waitLabel(ago(3), now)).toBe("há 3 h");
    expect(waitLabel(ago(26), now)).toBe("há 1 dia");
    expect(waitLabel(ago(80), now)).toBe("há 3 dias");
  });
});

describe("medianResponseHours", () => {
  it("ignora pedidos sem resposta e calcula a mediana", () => {
    expect(medianResponseHours([
      { requestedAt: ago(10), respondedAt: ago(9) },
      { requestedAt: ago(10), respondedAt: ago(7) },
      { requestedAt: ago(10), respondedAt: ago(4) },
      { requestedAt: ago(10), respondedAt: null },
    ])).toBe(3);
    expect(medianResponseHours([{ requestedAt: ago(4), respondedAt: ago(3) }, { requestedAt: ago(4), respondedAt: ago(1) }])).toBe(2);
    expect(medianResponseHours([])).toBeNull();
  });
  it("formata horas", () => {
    expect(formatHours(0.5)).toBe("30 min");
    expect(formatHours(2.5)).toBe("2,5 h");
    expect(formatHours(30)).toBe("30 h");
    expect(formatHours(72)).toBe("3 dias");
  });
});
