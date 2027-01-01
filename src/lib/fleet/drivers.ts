import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mustData } from "@/lib/db-result";
import { todayIso } from "@/lib/format";
import type { OrgRole } from "@/lib/types";

/** Período vigente hoje: ends_on é o dia em que a pessoa deixou o veículo. */
export const isCurrentPeriod = (p: { starts_on: string; ends_on: string | null }, today: string) => p.starts_on <= today && (p.ends_on === null || p.ends_on > today);

export interface FleetSettings { drivers_only_assigned: boolean }

/**
 * A regra "Registrar só nos próprios veículos" limita o registro, nunca a consulta (DT-032). Espelha
 * `can_log_vehicle`, que decide no banco: sem o recurso de motoristas no plano, ela não tem efeito.
 */
export const logsOnlyAssigned = (settings: FleetSettings | null, plan: { features?: Record<string, unknown> } | null | undefined) =>
  settings?.drivers_only_assigned === true && plan?.features?.drivers === true;

/** Veículos da conta em que a pessoa só consulta, segundo o banco. Leitura: todos. Gestores: nenhum. */
export async function blockedVehicles(supabase: SupabaseClient, orgId: string): Promise<Set<string>> {
  return new Set(mustData(await supabase.rpc("my_blocked_vehicles", { p_org: orgId }), "veículos só de consulta") as string[]);
}
export const READ_ONLY_VEHICLE = "Este veículo não está com você, então aqui você só consulta. Quem responde à oficina é o gestor da conta ou quem está com o veículo.";

export const READ_ONLY_ROLE = "Seu papel nesta conta é Leitura: você consulta tudo, mas não registra nem responde à oficina.";
/** O motivo, em uma linha, para quem só consulta. */
export const readOnlyReason = (role: OrgRole | undefined) => (role === "viewer" ? READ_ONLY_ROLE : READ_ONLY_VEHICLE);

export async function currentDriverVehicleIds(supabase: SupabaseClient, orgId: string, userId: string): Promise<Set<string>> {
  const today = todayIso();
  // Falha na consulta não pode virar "nenhum veículo com você".
  const res = await supabase.from("vehicle_drivers").select("vehicle_id, starts_on, ends_on").eq("org_id", orgId).eq("user_id", userId).lte("starts_on", today).or(`ends_on.is.null,ends_on.gt.${today}`);
  return new Set((mustData(res, "veículos do motorista") as { vehicle_id: string }[]).map((d) => d.vehicle_id));
}
