import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AsaasError, findSubscriptions, maybeCreated, refundBankSlip, refundPayment } from "@/lib/payments/asaas";
import { refundOutcome } from "@/lib/payments/refunds";
import { formatLastDay } from "@/lib/format";

describe("criação sem resposta no Asaas", () => {
  it("tempo esgotado, conexão perdida e erro 5xx deixam dúvida; recusa 4xx não", () => {
    for (const e of [new DOMException("tempo", "TimeoutError"), new TypeError("fetch failed"), new AsaasError(502, "x"), new AsaasError(408, "x")]) expect(maybeCreated(e)).toBe(true);
    for (const e of [new AsaasError(400, "x"), new AsaasError(401, "x")]) expect(maybeCreated(e)).toBe(false);
  });
  it("só aceita assinatura viva com a mesma referência", async () => {
    vi.stubEnv("ASAAS_API_KEY", "k"); vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "t");
    const data = [{ id: "a", externalReference: "r1" }, { id: "b", externalReference: "outra" }, { id: "c", externalReference: "r1", deleted: true }];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data })));
    expect(await findSubscriptions("r1")).toEqual(["a"]);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    await expect(findSubscriptions("r1")).rejects.toThrow();
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });
});

describe("devolução", () => {
  const pix = { amount_cents: 1990, method: "pix", state: "processing" as const };
  const paid = (refunds: { status: string; value: number }[] = [], status = "RECEIVED") => ({ status, refunds });
  it("só conclui com a confirmação do gateway", () => {
    expect(refundOutcome(paid([], "REFUNDED"), pix, 0)).toEqual({ state: "done" });
    expect(refundOutcome(paid([{ status: "DONE", value: 19.9 }]), pix, 0)).toEqual({ state: "done" });
    expect(refundOutcome(paid([{ status: "DONE", value: 5 }]), pix, 0)).toBeNull();
    expect(refundOutcome(paid([{ status: "PENDING", value: 19.9 }]), pix, 0)).toBeNull();
    expect(refundOutcome(paid([{ status: "CANCELLED", value: 19.9 }]), pix, 0)?.state).toBe("failed");
  });
  it("sem resposta: espera antes de liberar outro pedido e reconhece o que chegou", () => {
    const sending = { ...pix, state: "sending" as const };
    expect(refundOutcome(paid(), sending, 60_000)).toBeNull();
    expect(refundOutcome(paid(), sending, 11 * 60_000)?.state).toBe("failed");
    expect(refundOutcome(paid([{ status: "PENDING", value: 19.9 }]), sending, 0)).toEqual({ state: "processing" });
    expect(refundOutcome(paid([], "REFUND_REQUESTED"), { ...sending, method: "boleto" }, 0)).toEqual({ state: "awaiting_payer" });
  });
  it("usa o endereço certo para cada forma de pagamento e recusa link estranho", async () => {
    vi.stubEnv("ASAAS_API_KEY", "k"); vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "t"); vi.stubEnv("ASAAS_BASE_URL", "https://x/v3");
    const calls: [string, unknown][] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, i: RequestInit) => { calls.push([`${i.method} ${u}`, i.body ? JSON.parse(String(i.body)) : null]); return Response.json({ requestUrl: "javascript:1" }); }));
    await refundPayment("pay_1", { value: 19.9, description: "d" });
    expect(await refundBankSlip("pay_2")).toBeNull();
    expect(calls).toEqual([["POST https://x/v3/payments/pay_1/refund", { value: 19.9, description: "d" }], ["POST https://x/v3/payments/pay_2/bankSlip/refund", null]]);
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });
  it("período que acaba à meia-noite vale até o dia anterior", () => {
    expect(formatLastDay("2026-01-30T03:00:00Z")).toBe("29/01/2026");
  });
});
