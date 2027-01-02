import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { mustData } from "@/lib/db-result";
import { safeNext } from "@/lib/redirects";
import { AuthUnavailableError, isAuthOutage, loginHref, PATH_HEADER, SessionEndedError, type SessionNeed } from "@/lib/session-ended";
import { createClient } from "@/lib/supabase/server";
import type { OrgRole, Plan, PlatformRole } from "@/lib/types";

export const ACTIVE_ORG_COOKIE = "ec_org";

export const getSessionUser = cache(async () => {
  const supabase = await createClient({ keepCookies: true });
  const { data, error } = await supabase.auth.getUser();
  if (isAuthOutage(error)) throw new AuthUnavailableError();
  if (error || !data.user) return null;
  return data.user;
});

/**
 * Situação das duas etapas nesta sessão. Os autenticadores vêm do serviço de Auth
 * (getUser), não do cookie. O banco repete a regra em mfa_ok().
 */
export const getSessionAuth = cache(async () => {
  const user = await getSessionUser();
  if (!user) return null;
  const { data, error } = await (await createClient()).auth.getClaims();
  if (isAuthOutage(error)) throw new AuthUnavailableError();
  const verified = data?.claims.aal === "aal2";
  const hasMfa = (user.factors ?? []).some((f) => f.status === "verified");
  return { user, verified, needsMfa: hasMfa && !verified };
});

/**
 * Sem sessão completa: na navegação, leva para entrar e voltar à mesma página. Em server action chamada pela tela,
 * redirecionar apagaria o que a pessoa escreveu: o erro vira mensagem no formulário (useKeepAction).
 */
async function denySession(need: SessionNeed): Promise<never> {
  const h = await headers();
  if (h.has("next-action")) throw new SessionEndedError(need);
  redirect(loginHref(need, safeNext(h.get(PATH_HEADER))));
}

/** Exige sessão completa: sem login vai para /entrar; com autenticador ativo e só a senha, pede o código. */
export async function requireUser() {
  const auth = await getSessionAuth();
  if (!auth) return denySession("login");
  if (auth.needsMfa) return denySession("mfa");
  return auth.user;
}

/** O mesmo para rotas que respondem JSON ou arquivo. */
export async function requireApiUser(): Promise<{ user: User; response?: undefined } | { user?: undefined; response: Response }> {
  const auth = await getSessionAuth();
  if (!auth) return { response: Response.json({ error: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  if (auth.needsMfa) return { response: Response.json({ error: "Confirme o código do autenticador para continuar." }, { status: 403 }) };
  return { user: auth.user };
}

export interface Membership {
  org_id: string;
  role: OrgRole;
  organizations: { id: string; name: string; kind: "personal" | "family" | "company" };
}

export const getContext = cache(async () => {
  const user = await requireUser();
  const supabase = await createClient();
  const [profileRes, membershipsRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, phone, platform_role").eq("id", user.id).maybeSingle(),
    supabase.from("organization_members").select("org_id, role, organizations(id, name, kind)").eq("user_id", user.id),
  ]);
  const profile = mustData(profileRes, "perfil");
  const list = (mustData(membershipsRes, "contas da pessoa") ?? []) as unknown as Membership[];
  const cookieStore = await cookies();
  const wanted = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  const active = list.find((m) => m.org_id === wanted) ?? list.find((m) => m.organizations.kind === "personal" && m.role === "owner") ?? list[0];
  if (!active) throw new Error("Usuário sem organização vinculada.");

  const [planRes, vehiclesRes] = await Promise.all([
    supabase.rpc("org_current_plan", { p_org: active.org_id }).maybeSingle(),
    supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("org_id", active.org_id).is("archived_at", null),
  ]);
  // Falha aqui não pode virar "plano Gratuito" nem "nenhum veículo".
  const plan = mustData(planRes, "plano da conta");
  mustData(vehiclesRes, "total de veículos");

  return {
    user,
    supabase,
    profile: profile as { id: string; full_name: string | null; phone: string | null; platform_role: PlatformRole } | null,
    memberships: list,
    org: active.organizations,
    role: active.role,
    plan: plan as Plan | null,
    vehicleCount: vehiclesRes.count ?? 0,
  };
});

export function canManage(role: OrgRole) {
  return role === "owner" || role === "admin" || role === "manager";
}
export function canLog(role: OrgRole) {
  return canManage(role) || role === "driver";
}

export async function requireStaff(roles: PlatformRole[] = ["admin"]) {
  const ctx = await getContext();
  const r = ctx.profile?.platform_role ?? "user";
  if (r !== "super_admin" && !roles.includes(r)) redirect("/app");
  // Equipe sem duas etapas não entra no painel, mas segue no app, onde pode ativar.
  if (!(await getSessionAuth())?.verified) redirect("/app/configuracoes?mfa=obrigatoria");
  return ctx;
}
