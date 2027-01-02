import { describe, expect, it } from "vitest";
import { formatDelta, formatQty, partLabel } from "@/lib/parts";

describe("estoque de peças", () => {
  it("mostra quantidade e diferença com sinal", () => {
    expect(formatQty("12.50")).toBe("12,5");
    expect(formatQty(-2)).toBe("−2");
    expect(formatDelta(5)).toBe("+5");
    expect(formatDelta("-1.25")).toBe("−1,25");
    expect(formatDelta(0)).toBe("0");
  });
  it("diferencia peças de mesmo nome por marca e código", () => {
    expect(partLabel({ name: "Filtro de óleo", brand: "Marca A", reference: "X1" })).toBe("Filtro de óleo, Marca A, ref. X1");
    expect(partLabel({ name: "Filtro de óleo", brand: null, reference: null })).toBe("Filtro de óleo");
  });
});
