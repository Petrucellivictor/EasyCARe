import { describe, expect, it } from "vitest";
import { compareDue, dueIn, isUndated, type DueItem } from "@/lib/maintenance/due";

const item = (catalog_id: string, o: Partial<DueItem> = {}): DueItem => ({ catalog_id, status: "soon", estimated_due_date: null, remaining_km: null, remaining_days: null, ...o });

describe("itens com e sem data", () => {
  const list = [
    item("e", { remaining_km: 900 }),
    item("d", { remaining_km: 300 }),
    item("c", { estimated_due_date: "2027-03-01", remaining_days: 59 }),
    item("b", { estimated_due_date: "2027-01-10", remaining_days: 9, remaining_km: 5000 }),
    item("f", { remaining_km: 900 }),
    item("a", { status: "urgent", remaining_km: 200 }),
  ];
  it("gravidade, depois data, depois km, igual em qualquer ordem de entrada", () => {
    const want = ["a", "b", "c", "d", "e", "f"];
    for (let i = 0; i < list.length; i++) {
      const turned = [...list.slice(i), ...list.slice(0, i)];
      expect(turned.sort(compareDue).map((x) => x.catalog_id)).toEqual(want);
      expect(turned.reverse().sort(compareDue).map((x) => x.catalog_id)).toEqual(want);
    }
  });
  it("sem data mostra km e nunca inventa dias", () => {
    expect(dueIn(list[1], "car")).toBe("em 300 km");
    expect(dueIn(list[3], "car")).toBe("em 9 dias");
    expect(isUndated(item("x"))).toBe(false);
    expect(dueIn(item("x"), "car")).toBe("—");
  });
});
