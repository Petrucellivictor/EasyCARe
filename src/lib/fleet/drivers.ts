import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mustData } from "@/lib/db-result";
import { todayIso } from "@/lib/format";

/** Período vigente hoje: ends_on é o dia em que a pessoa deixou o veículo. */
export const isCurrentPeriod = (p: { starts_on: string; ends_on: string | null }, today: string) => p.starts_on <= today && (p.ends_on === null || p.ends_on > today);

export async function currentDriverVehicleIds(supabase: SupabaseClient, orgId: string, userId: string): Promise<Set<string>> {
  const today = todayIso();
  // Falha na consulta não pode virar "nenhum veículo com você".
  const res = await supabase.from("vehicle_drivers").select("vehicle_id, starts_on, ends_on").eq("org_id", orgId).eq("user_id", userId).lte("starts_on", today).or(`ends_on.is.null,ends_on.gt.${today}`);
  return new Set((mustData(res, "veículos do motorista") as { vehicle_id: string }[]).map((d) => d.vehicle_id));
}
