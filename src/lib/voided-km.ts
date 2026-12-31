import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** `previousKm`: a que valia antes do registro anulado (sugestão para o campo). Nulo se não houver. */
export interface KmFromVoided { km: number; previousKm: number | null }

/**
 * Depois de anular manutenção ou abastecimento: a km atual do veículo ainda é a daquele registro?
 * A anulação já valeu, então falha aqui não a desfaz: vira aviso para a pessoa conferir.
 */
export async function voidedKm(supabase: SupabaseClient, recordId: string): Promise<{ kmFromVoided?: KmFromVoided; ok?: string }> {
  const { data, error } = await supabase.rpc("voided_km", { p_record: recordId }).maybeSingle<{ km: number; previous_km: number | null }>();
  if (error) {
    console.error("[banco] km do registro anulado", error.code ?? "sem código");
    return { ok: "Registro anulado. Não foi possível conferir a quilometragem: veja se a atual do veículo está certa." };
  }
  return data ? { kmFromVoided: { km: data.km, previousKm: data.previous_km } } : {};
}
