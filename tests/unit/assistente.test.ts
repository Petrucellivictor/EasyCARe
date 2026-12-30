import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rpc: vi.fn(), create: vi.fn(), servicesError: null as { message: string } | null, inserted: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@anthropic-ai/sdk", async (original) => {
  const real = await original<typeof import("@anthropic-ai/sdk")>();
  class Fake extends real.default { constructor() { super({ apiKey: "teste" }); Object.assign(this, { beta: { messages: { parse: m.create } } }); } }
  return { ...real, default: Fake };
});
const query = (result: () => unknown) => {
  const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok) };
  for (const k of ["select", "eq", "is", "order", "limit", "overrideTypes"]) q[k] = () => q;
  return q;
};
vi.mock("@/lib/auth", () => ({ getContext: async () => ({
  user: { id: "u" }, profile: { full_name: "Zuleide Quixaba" },
  supabase: { rpc: m.rpc, from: () => query(() => ({ data: m.servicesError ? null : [{ title: "Freio na Oficina do Zé", performed_at: "2026-01-01", km: 1, provider_name: "Oficina do Zé" }], error: m.servicesError })) },
}) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: m.rpc, from: (t: string) => t === "ai_consultations" ? { insert: m.inserted } : query(() => ({ data: [{ profiles: { full_name: "Tibúrcio Ramalho" }, organizations: { name: "Frota Xis" } }], error: null })) }) }));
vi.mock("@/lib/vehicles", () => ({ getVehicleOr404: async () => ({ id: "v", org_id: "o", vehicle_type: "car", make_name: "Fiat", model_name: "Uno", model_year: 2015, engine: null, fuel: null, current_km: 10 }) }));

const ask = async () => {
  const { askAssistant } = await import("@/app/app/veiculos/[id]/assistente/actions");
  const f = new FormData();
  f.set("symptom", "O Tibúrcio e a zuleide quixaba ouviram um barulho na Oficina do Zé");
  return askAssistant("11111111-1111-4111-8111-111111111111", undefined, f);
};
const refunds = () => m.rpc.mock.calls.filter(([name]) => name === "ai_refund").length;

describe("cota do assistente", () => {
  beforeEach(() => { vi.stubEnv("ANTHROPIC_API_KEY", "teste"); vi.clearAllMocks(); m.servicesError = null; m.rpc.mockResolvedValue({ data: null, error: null }); m.inserted.mockResolvedValue({ error: null }); vi.spyOn(console, "error").mockImplementation(() => undefined); });
  const answer = { summary: "s" };
  const cases: [string, () => void][] = [
    ["recusa", () => m.create.mockResolvedValue({ stop_reason: "refusal", parsed_output: null, model: "x" })],
    ["resposta cortada", () => m.create.mockResolvedValue({ stop_reason: "max_tokens", parsed_output: answer, model: "x" })],
    ["erro do provedor", () => m.create.mockRejectedValue(new Error("fora do ar"))],
    ["falha antes do envio", () => { m.servicesError = { message: "banco" }; }],
  ];
  it.each(cases)("devolve em caso de %s", async (_name, arrange) => {
    arrange();
    const r = await ask();
    expect(r?.error).toBeTruthy();
    expect(refunds()).toBe(1);
    expect(m.inserted).not.toHaveBeenCalled();
  });
  it("não envia nomes da conta nem do prestador", async () => {
    m.create.mockResolvedValue({ stop_reason: "refusal", parsed_output: null, model: "x" });
    await ask();
    const sent = JSON.stringify(m.create.mock.calls[0]);
    for (const s of ["Tibúrcio", "uleide", "uixaba", "do Zé"]) expect(sent).not.toContain(s);
    expect(sent).toContain("barulho");
  });
  it("não devolve quando o limite do dia recusou antes", async () => {
    m.rpc.mockResolvedValueOnce({ data: null, error: { message: "AI_DAILY_LIMIT" } });
    await ask();
    expect(refunds()).toBe(0);
    expect(m.create).not.toHaveBeenCalled();
  });
});
