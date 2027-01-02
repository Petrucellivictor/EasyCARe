import { beforeEach, expect, it, vi } from "vitest";

const TOKEN = "segredo_do_link_da_os_123456";
const ID = "11111111-1111-4111-8111-111111111111";
const m = vi.hoisted(() => ({ deleted: [] as { name: string; path: string }[], cookies: [] as { name: string; value: string; options: Record<string, unknown> }[], auth: null as { needsMfa: boolean } | null, rpc: { data: null as unknown, error: null as { message: string } | null }, notified: [] as { ids: string[]; link?: string; title: string; body: string }[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: ({ name, value, ...options }: { name: string; value: string }) => { m.cookies.push({ name, value, options }); }, delete: (key: { name: string; path: string }) => { m.deleted.push(key); } }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));
vi.mock("@/lib/auth", () => ({ getSessionAuth: async () => m.auth }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: async () => m.rpc }) }));
vi.mock("@/lib/notifications/inapp", () => ({ workshopStaff: async (_: string, managers?: boolean) => (managers ? ["dona"] : ["dona", "mecânico"]), notifyUsers: async (ids: string[], n: { title: string; body: string }) => { m.notified.push({ ids, ...n }); } }));

import { isMissingObject } from "@/lib/db-result";
import { claimVehicle, signInToClaim } from "@/app/(public)/os/[token]/actions";

const form = (o: Record<string, string> = {}) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
beforeEach(() => { Object.assign(m, { deleted: [], cookies: [], auth: { needsMfa: false }, rpc: { data: null, error: null }, notified: [] }); });

it.each([["signup", "/cadastro"], ["login", "/entrar"], ["mfa", "/entrar/mfa"], ["https://outro.site", "/entrar"]])("entrar (%s) não leva o link no endereço", async (to, path) => {
  await expect(signInToClaim(TOKEN, form({ to }))).rejects.toThrow(`REDIRECT ${path}?next=%2Fos%2Fvoltar`);
  expect(m.cookies).toEqual([{ name: "ec_os", value: TOKEN, options: expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }) }]);
});
it("endereço inválido não entra no cookie", async () => {
  await expect(signInToClaim("//outro.site", form())).rejects.toThrow("REDIRECT /entrar?next=%2Fos%2Fvoltar");
  expect(m.cookies).toEqual([]);
});
it.each([null, { needsMfa: true }])("sem sessão completa, nada é pedido", async (auth) => {
  m.auth = auth;
  const r = await claimVehicle(TOKEN, undefined, form());
  expect(r?.error).toMatch(/nada foi pedido/);
  expect(m.notified).toEqual([]);
});
it("a oficina é avisada uma vez, sem nome nem link da OS no aviso", async () => {
  m.rpc.data = { created: true, workshop_id: ID, customer_id: ID };
  expect((await claimVehicle(TOKEN, undefined, form()))?.ok).toMatch(/avisada/);
  expect(m.deleted).toEqual([{ name: "ec_os", path: "/" }]); // apagar com outro caminho não apaga
  expect(m.notified).toHaveLength(1);
  expect(m.notified[0].ids).toEqual(["dona"]); // só quem pode responder
  expect(JSON.stringify(m.notified)).not.toContain(TOKEN);
  m.rpc.data = { created: false, workshop_id: ID, customer_id: ID };
  await claimVehicle(TOKEN, undefined, form());
  expect(m.notified).toHaveLength(1);
});

it("banco sem a tabela é diferente de consulta que falhou", () => {
  for (const code of ["42P01", "42883", "PGRST200", "PGRST202", "PGRST205"]) expect(isMissingObject({ code })).toBe(true);
  for (const error of [null, {}, { code: "42501" }, { code: "57014" }]) expect(isMissingObject(error)).toBe(false);
});
