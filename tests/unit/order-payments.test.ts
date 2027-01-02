import { describe, expect, it } from "vitest";
import { itemTotalCents } from "@/lib/format";
import { byMethod, netCents, paidCents, paymentBalance, readMonth, shiftMonth } from "@/lib/order-payments";

const p = (amount_cents: number, method: "pix" | "cash" | "credit", voided = false, kind: "payment" | "refund" = "payment") => ({ kind, amount_cents, method, voided_at: voided ? "2027-01-02T12:00:00Z" : null });

describe("recebimentos da oficina", () => {
  it("anulado não soma no total nem por forma de pagamento", () => {
    const list = [p(1000, "pix"), p(5000, "cash"), p(9000, "credit", true), p(500, "pix")];
    expect(paidCents(list)).toBe(6500);
    expect(byMethod(list)).toEqual([{ method: "cash", cents: 5000 }, { method: "pix", cents: 1500 }]);
  });
  it("devolução sai do que ficou com a oficina e não reabre o saldo", () => {
    const list = [p(1000, "pix"), p(300, "pix", false, "refund"), p(200, "cash", false, "refund")];
    expect(paidCents(list)).toBe(1000);
    expect(netCents(list)).toBe(500);
    expect(byMethod(list)).toEqual([{ method: "pix", cents: 700 }, { method: "cash", cents: -200 }]);
  });
  it("situação da conta: devolução total não vira tudo pago", () => {
    const back = (c: number) => p(c, "pix", false, "refund");
    expect(paymentBalance(300, [p(100, "pix"), back(30)])).toEqual({ kind: "due", cents: 200 });
    expect(paymentBalance(300, [p(300, "pix")])).toEqual({ kind: "settled", cents: 0 });
    expect(paymentBalance(300, [p(300, "pix"), back(300)])).toEqual({ kind: "refunded", cents: 300 });
    expect(paymentBalance(300, [p(300, "pix"), back(300), p(300, "cash")])).toEqual({ kind: "settled", cents: 0 });
    expect(paymentBalance(200, [p(300, "pix")])).toEqual({ kind: "extra", cents: 100 });
    expect(paymentBalance(200, [p(300, "pix"), back(100)])).toEqual({ kind: "settled", cents: 0 });
  });
  it("total do item arredonda como o banco", () => {
    expect(itemTotalCents({ quantity: 0.29, unit_price_cents: 1450 })).toBe(421);
    expect(itemTotalCents({ quantity: "1.5", unit_price_cents: 333 })).toBe(500);
  });
  it("mês inválido ou futuro vira o mês atual", () => {
    expect(readMonth("2026-12", "2027-01-02")).toBe("2026-12");
    for (const bad of [undefined, "2027-02", "2026-13", "abc"]) expect(readMonth(bad, "2027-01-02")).toBe("2027-01");
  });
  it("muda de mês atravessando o ano", () => {
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});
