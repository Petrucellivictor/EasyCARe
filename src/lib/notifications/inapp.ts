import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";

type Kind = "appointment" | "chat" | "service_order" | "system";

/**
 * Cria notificações no app para usuários já autorizados pela regra da ação
 * (chamar só DEPOIS de a operação ter passado pelo RLS/banco).
 * Falhas não interrompem a ação principal.
 */
export async function notifyUsers(userIds: string[], n: { kind: Kind; title: string; body: string; link?: string; orgId?: string | null; vehicleId?: string | null; dedupeKey?: string }) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (ids.length === 0 || !serverEnv.supabaseSecretKey) return;
  try {
    const admin = createAdminClient();
    const rows = ids.map((user_id) => ({
      user_id, kind: n.kind, title: n.title, body: n.body, link: n.link ?? null,
      org_id: n.orgId ?? null, vehicle_id: n.vehicleId ?? null,
      dedupe_key: n.dedupeKey ? `${n.dedupeKey}:${user_id}` : null,
    }));
    for (const row of rows) {
      const { error } = await admin.from("notifications").insert(row);
      if (error && error.code !== "23505") console.warn("[easycare] notificação não criada:", error.message);
    }
  } catch (e) {
    console.warn("[easycare] notificação não criada:", e instanceof Error ? e.message : e);
  }
}

/** Membros (com poder de decisão) da organização dona de um veículo. */
export async function orgDecisionMakers(orgId: string): Promise<string[]> {
  if (!serverEnv.supabaseSecretKey) return [];
  const admin = createAdminClient();
  const { data } = await admin.from("organization_members").select("user_id").eq("org_id", orgId).in("role", ["owner", "admin", "manager"]);
  return (data ?? []).map((r: { user_id: string }) => r.user_id);
}

/** Funcionários ativos de uma oficina. `managers`: só responsável e gerentes. */
export async function workshopStaff(workshopId: string, managers = false): Promise<string[]> {
  if (!serverEnv.supabaseSecretKey) return [];
  const admin = createAdminClient();
  const staff = admin.from("workshop_employees").select("user_id").eq("workshop_id", workshopId).eq("is_active", true);
  const { data } = await (managers ? staff.in("role", ["owner", "manager"]) : staff);
  return (data ?? []).map((r: { user_id: string }) => r.user_id);
}
