import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mustData } from "@/lib/db-result";
import { dbErrorMessage } from "@/lib/validation";
import type { VehicleType } from "@/lib/types";

/**
 * Quem pode registrar e quem pode gerenciar este veículo, segundo o banco (vale também a regra "só nos próprios veículos").
 * Lança se a consulta falhar: falha não é "sem permissão". Em server action use `accessError`, que não derruba o formulário.
 */
export async function vehicleAccess(supabase: SupabaseClient, vehicleId: string) {
  const [log, manage] = await Promise.all([
    supabase.rpc("can_log_vehicle", { p_vehicle: vehicleId }), supabase.rpc("can_manage_vehicle", { p_vehicle: vehicleId }),
  ]);
  return { log: mustData(log, "permissão de registro") === true, manage: mustData(manage, "permissão de gestão") === true };
}

export const ACCESS_CHECK_FAILED = "Não foi possível conferir sua permissão agora. Nada foi salvo. Tente de novo.";

/** Para server actions: `null` se pode seguir, ou a mensagem para devolver em `{ error }`, sem perder o que a pessoa digitou. */
export async function accessError(supabase: SupabaseClient, vehicleId: string, need: "log" | "manage", denied: string): Promise<string | null> {
  try {
    return (await vehicleAccess(supabase, vehicleId))[need] ? null : denied;
  } catch {
    return ACCESS_CHECK_FAILED; // o motivo já foi registrado por mustData
  }
}

/** Pode corrigir a km deste veículo? `undefined` quando não deu para conferir: a mensagem fica neutra. */
export async function canCorrectKm(supabase: SupabaseClient, vehicleId: string): Promise<boolean | undefined> {
  try {
    return (await vehicleAccess(supabase, vehicleId)).manage;
  } catch {
    return undefined;
  }
}

/** Como `dbErrorMessage`, e nas recusas de quilometragem diz a quem não pode corrigir que chame o gestor da conta. */
export async function vehicleErrorMessage(supabase: SupabaseClient, vehicleId: string, message: string | undefined, type?: VehicleType): Promise<string> {
  return dbErrorMessage(message, { type, ...(/KM_(DECREASE|IMPLAUSIBLE)/.test(message ?? "") ? { canCorrectKm: await canCorrectKm(supabase, vehicleId) } : {}) });
}
