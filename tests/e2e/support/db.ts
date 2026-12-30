import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import type { Browser, BrowserContext, BrowserContextOptions, Page } from "@playwright/test";
import { required } from "./env";

export const PASSWORD = "Teste-e2e-2026";
export type StaffRole = "support" | "moderator" | "finance" | "admin" | "super_admin";
export type PlanCode = "free" | "family" | "fleet" | "fleet_pro";
export interface TestUser { id: string; email: string; name: string; orgId: string }

let adminClient: SupabaseClient | undefined;
/** Chave secreta: preparar cenário e conferir o dado no banco, nunca para simular a ação do usuário. */
export function admin(): SupabaseClient {
  adminClient ??= createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  return adminClient;
}

/** Falha com a mensagem do banco em vez de seguir com dado vazio. */
export async function must<T>(q: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  if (data == null) throw new Error("O banco não devolveu dados.");
  return data;
}

let seq = 0;
export function uniqueEmail(label: string): string {
  return `e2e-${required("E2E_RUN")}-${process.env.TEST_PARALLEL_INDEX ?? "0"}-${Date.now().toString(36)}${seq++}-${label}@example.com`;
}
export function uniquePlate(): string {
  const L = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
  const N = () => Math.floor(Math.random() * 10);
  return `${L()}${L()}${L()}${N()}${L()}${N()}${N()}`;
}

export async function personalOrg(userId: string): Promise<string> {
  const org = await must(admin().from("organizations").select("id").eq("owner_id", userId).eq("kind", "personal").single<{ id: string }>());
  return org.id;
}

export async function createUser(label: string, o: { name?: string; plan?: PlanCode; staff?: StaffRole } = {}): Promise<TestUser> {
  const email = uniqueEmail(label);
  const name = o.name ?? `Teste ${label}`;
  const { data, error } = await admin().auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name, terms_version: "e2e", privacy_version: "e2e" },
  });
  if (error || !data.user) throw new Error(`Não foi possível criar ${email}: ${error?.message}`);
  const orgId = await personalOrg(data.user.id);
  if (o.plan) await setPlan(orgId, o.plan);
  if (o.staff) await must(admin().from("profiles").update({ platform_role: o.staff }).eq("id", data.user.id).select("id"));
  return { id: data.user.id, email, name, orgId };
}

export async function setPlan(orgId: string, code: PlanCode) {
  await must(admin().rpc("change_org_plan", { p_org: orgId, p_plan_code: code }));
}

export async function addMember(orgId: string, user: TestUser, role: "admin" | "manager" | "driver" | "viewer") {
  await must(admin().from("organization_members").insert({ org_id: orgId, user_id: user.id, role }).select("user_id"));
}

/** Cliente com a sessão da pessoa (RLS valendo), para tentar pela API o que a tela não oferece. */
export async function clientFor(user: Pick<TestUser, "email">, password = PASSWORD): Promise<SupabaseClient> {
  const c = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email: user.email, password });
  if (error) throw error;
  return c;
}

/** Contexto do navegador já autenticado, com os mesmos cookies que o app grava no login. */
export async function login(browser: Browser, user: Pick<TestUser, "email">, options: BrowserContextOptions = {}): Promise<{ context: BrowserContext; page: Page }> {
  const jar = new Map<string, string>();
  const c = createServerClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => { for (const { name, value } of list) if (value) jar.set(name, value); else jar.delete(name); } },
  });
  const { error } = await c.auth.signInWithPassword({ email: user.email, password: PASSWORD });
  if (error) throw error;
  const context = await browser.newContext(options);
  await context.addCookies([...jar].map(([name, value]) => ({ name, value, url: required("NEXT_PUBLIC_APP_URL"), sameSite: "Lax" as const })));
  return { context, page: await context.newPage() };
}

export interface VehicleSeed { vehicle_type?: string; make_name?: string; model_name?: string; plate?: string | null; current_km?: number; weekly_km_avg?: number | null; manufacture_year?: number; model_year?: number }
export async function createVehicle(user: TestUser, v: VehicleSeed = {}, orgId = user.orgId): Promise<string> {
  const row = await must(admin().from("vehicles").insert({
    vehicle_type: "car", make_name: "Volkswagen", model_name: "Gol", plate: uniquePlate(), current_km: 40000, manufacture_year: 2020, model_year: 2021,
    current_km_updated_at: new Date().toISOString(), ...v, org_id: orgId, created_by: user.id,
  }).select("id").single<{ id: string }>());
  return row.id;
}

export async function catalogId(code: string): Promise<string> {
  return (await must(admin().from("maintenance_catalog").select("id").eq("code", code).single<{ id: string }>())).id;
}

const SP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
/** Data em Brasília (AAAA-MM-DD), deslocada em dias. */
export const day = (offset = 0) => SP.format(new Date(Date.now() + offset * 86_400_000));
export const br = (iso: string) => iso.split("-").reverse().join("/");
