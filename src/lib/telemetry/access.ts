import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Quem pode registrar e quem pode gerenciar este veículo, segundo o banco (vale também a regra "só nos próprios veículos"). */
export async function vehicleAccess(supabase: SupabaseClient, vehicleId: string) {
  const [log, manage] = await Promise.all([
    supabase.rpc("can_log_vehicle", { p_vehicle: vehicleId }), supabase.rpc("can_manage_vehicle", { p_vehicle: vehicleId }),
  ]);
  return { log: log.data === true, manage: manage.data === true };
}
