import { describe, expect, it } from "vitest";
import { deadlineDedupeKey, deadlineMessage, deadlineStatus, deadlineTrigger, isDeadlineKind } from "@/lib/deadlines";

describe("estado do prazo", () => {
  const today = "2026-12-09";
  it("classifica pela data", () => {
    expect(deadlineStatus("2026-12-08", today)).toEqual({ status: "overdue", days: -1 });
    expect(deadlineStatus("2026-12-09", today).status).toBe("urgent");
    expect(deadlineStatus("2026-12-16", today).status).toBe("urgent");
    expect(deadlineStatus("2026-12-17", today).status).toBe("soon");
    expect(deadlineStatus("2027-01-08", today).status).toBe("soon");
    expect(deadlineStatus("2027-01-09", today).status).toBe("scheduled");
  });
  it("atravessa a virada do ano sem erro de fuso", () => {
    expect(deadlineStatus("2027-01-01", "2026-12-31").days).toBe(1);
  });
});

describe("gatilhos de aviso", () => {
  it("usa a menor janela que cobre os dias restantes", () => {
    expect(deadlineTrigger(45)).toBeNull();
    expect(deadlineTrigger(30)).toBe("d30");
    expect(deadlineTrigger(20)).toBe("d30");
    expect(deadlineTrigger(10)).toBe("d15");
    expect(deadlineTrigger(3)).toBe("d7");
    expect(deadlineTrigger(1)).toBe("d1");
    expect(deadlineTrigger(0)).toBe("d0");
  });
  it("repete a cada 7 dias depois de vencido", () => {
    expect(deadlineTrigger(-1)).toBe("overdue:0");
    expect(deadlineTrigger(-6)).toBe("overdue:0");
    expect(deadlineTrigger(-7)).toBe("overdue:1");
  });
  it("chave muda quando a data do prazo é corrigida", () => {
    expect(deadlineDedupeKey("u", "d", "2027-03-31", "d30")).not.toBe(deadlineDedupeKey("u", "d", "2027-04-30", "d30"));
  });
});

describe("mensagens e tipos", () => {
  it("escreve a data no formato brasileiro", () => {
    expect(deadlineMessage({ title: "IPVA", vehicleLabel: "Onix 2021", dueOn: "2027-01-20", days: 12 }).body).toContain("20/01/2027");
    expect(deadlineMessage({ title: "Seguro", vehicleLabel: "Onix", dueOn: "2026-12-01", days: -8 }).title).toBe("Seguro vencido");
  });
  it("valida o tipo", () => {
    expect(isDeadlineKind("ipva")).toBe(true);
    expect(isDeadlineKind("multa")).toBe(false);
  });
});
