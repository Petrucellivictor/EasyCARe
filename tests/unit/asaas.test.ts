import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AsaasError, findSubscriptions, maybeCreated } from "@/lib/payments/asaas";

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
