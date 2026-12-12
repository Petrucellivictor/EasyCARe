import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { OrgRole, Plan, PlatformRole } from "@/lib/types";

export const ACTIVE_ORG_COOKIE = "ec_org";

export const getSessionUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
});

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect("/entrar");
  return user;
}

export interface Membership {
  org_id: string;
  role: OrgRole;
  organizations: { id: string; name: string; kind: "personal" | "family" | "company" };
}

export const getContext = cache(async () => {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, phone, platform_role").eq("id", user.id).single(),
    supabase.from("organization_members").select("org_id, role, organizations(id, name, kind)").eq("user_id", user.id),
  ]);
  const list = (memberships ?? []) as unknown as Membership[];
  const cookieStore = await cookies();
  const wanted = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  const active = list.find((m) => m.org_id === wanted) ?? list.find((m) => m.organizations.kind === "personal") ?? list[0];
  if (!active) throw new Error("Usuário sem organização vinculada.");

  const [{ data: plan }, { count: vehicleCount }] = await Promise.all([
    supabase.rpc("org_current_plan", { p_org: active.org_id }).single(),
    supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("org_id", active.org_id).is("archived_at", null),
  ]);

  return {
    user,
    supabase,
    profile: profile as { id: string; full_name: string | null; phone: string | null; platform_role: PlatformRole } | null,
    memberships: list,
    org: active.organizations,
    role: active.role,
    plan: plan as Plan | null,
    vehicleCount: vehicleCount ?? 0,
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
  return ctx;
}
