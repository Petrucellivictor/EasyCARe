import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "11111111-1111-4111-8111-111111111111";
const m = vi.hoisted(() => ({
  updates: [] as Record<string, unknown>[], rpcs: [] as { fn: string; args: Record<string, unknown> }[], order: [] as string[],
  kind: "access", rpc: { data: 2 as unknown, error: null as { message: string } | null }, email: false, sent: "sent",
  mails: [] as unknown[][], notified: [] as { ids: string[]; title: string; body: string; link?: string }[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));
const supabase = vi.hoisted(() => ({
  from: () => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) };
    for (const f of ["select", "eq", "in", "is"]) q[f] = () => q;
    q.update = (row: Record<string, unknown>) => { m.updates.push(row); return q; };
    q.single = async () => ({ data: { user_id: "titular", kind: m.kind }, error: null });
    return q;
  },
  rpc: async (fn: string, args: Record<string, unknown>) => { m.order.push(fn); m.rpcs.push({ fn, args }); return m.rpc; },
  auth: { admin: { getUserById: async () => { m.order.push("email lido"); return { data: { user: { email: "titular@x.com" } } }; } } },
}));
vi.mock("@/lib/auth", () => ({ requireStaff: async () => ({ supabase, user: { id: "adm" } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => supabase }));
vi.mock("@/lib/env", () => ({ integrations: { get email() { return m.email; }, payments: false }, env: {}, serverEnv: {} }));
vi.mock("@/lib/vehicles", () => ({ safeRecompute: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({}));
vi.mock("@/lib/payments/change-plan", () => ({}));
vi.mock("@/lib/notifications/inapp", () => ({ notifyUsers: async (ids: string[], n: { title: string; body: string }) => { m.notified.push({ ids, ...n }); } }));
vi.mock("@/lib/notifications/channels", () => ({ sendEmail: async (...a: unknown[]) => { m.mails.push(a); return { status: m.sent }; } }));

import { answerDataRequest, setWorkshopStatus } from "@/app/admin/actions";
import { isSuspended } from "@/lib/workshop-status";

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
beforeEach(() => { Object.assign(m, { updates: [], rpcs: [], order: [], mails: [], notified: [], kind: "access", email: false, sent: "sent", rpc: { data: 2, error: null } }); });

describe("resposta LGPD", () => {
  const long = `${"a".repeat(3990)}\nFIM`;
  const answer = (o: Record<string, string> = {}) => answerDataRequest(undefined, form({ id: ID, status: "completed", response: long, ...o }));
  it("grava inteira, o alerta aponta para Configurações e não promete e-mail sem provedor", async () => {
    const r = await answer();
    expect(m.updates[0]).toEqual({ status: "completed", response: long });
    expect(m.notified[0]).toMatchObject({ ids: ["titular"], link: "/app/configuracoes#solicitacoes" });
    expect(m.notified[0].body).not.toContain("aaa");
    expect(m.mails).toEqual([]);
    expect(r?.ok).not.toMatch(/e-mail/);
  });
  it("com provedor, manda o texto inteiro e diz quando não saiu", async () => {
    m.email = true;
    expect((await answer())?.ok).toMatch(/também foi enviada por e-mail/);
    expect(m.mails[0].slice(0, 3)).toEqual(["titular@x.com", expect.any(String), long]);
    m.sent = "failed";
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await answer())?.ok).toMatch(/O e-mail não foi enviado/);
  });
  it("quebra de linha do navegador conta um caractere; acima de 4.000 é erro claro", async () => {
    expect((await answer({ response: "ab\r\n".repeat(1333) }))?.ok).toBeTruthy();
    expect((await answer({ response: "a".repeat(4001) }))?.error).toMatch(/4\.000/);
  });
  it("exclusão exige confirmação e contato, e lê o e-mail antes de apagar", async () => {
    m.kind = "deletion";
    expect((await answer())?.error).toMatch(/Marque a confirmação/);
    expect(m.rpcs).toEqual([]);
    m.rpc = { data: null, error: { message: "DSR_CONTACT_REQUIRED" } };
    expect((await answer({ confirm: "on" }))?.error).toMatch(/marque o contato como feito/);
    m.rpc = { data: null, error: null }; m.order = []; m.email = true;
    expect((await answer({ confirm: "on" }))?.ok).toMatch(/enviada por e-mail/);
    expect(m.order).toEqual(["email lido", "anonymize_user"]);
  });
});

describe("suspender oficina", () => {
  const set = (o: Record<string, string>) => setWorkshopStatus(undefined, form({ id: ID, from: "approved", status: "suspended", ...o }));
  it("sem motivo ou confirmação nada é enviado ao banco", async () => {
    expect((await set({ reason: " abc ", confirm: "on" }))?.fieldErrors?.reason).toBeTruthy();
    expect((await set({ reason: "CNPJ inválido" }))?.error).toMatch(/confirmação/);
    expect(m.rpcs).toEqual([]);
  });
  it("com motivo, volta à lista dizendo quantos foram avisados; repetido não diz que suspendeu", async () => {
    await expect(set({ reason: "CNPJ inválido", confirm: "on" })).rejects.toThrow("REDIRECT /admin/oficinas?status=approved&feito=suspended&avisados=2");
    expect(m.rpcs[0].args).toEqual({ p_ws: ID, p_status: "suspended", p_reason: "CNPJ inválido" });
    await expect(set({ reason: "CNPJ inválido", confirm: "on", q: "Mecânica", p: "2" })).rejects.toThrow("status=approved&q=Mec%C3%A2nica&p=2&feito=suspended");
    m.rpc = { data: null, error: null };
    await expect(set({ reason: "CNPJ inválido", confirm: "on" })).rejects.toThrow("feito=igual");
  });
  it("oficina de conta excluída não aparece como suspensa", () => {
    expect(isSuspended({ name: "Oficina A", status: "suspended" })).toBe(true);
    expect(isSuspended({ name: "Oficina encerrada", status: "suspended" })).toBe(false);
    expect(isSuspended(null)).toBe(false);
  });
});
