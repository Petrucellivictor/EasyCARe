import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface BillingAlert {
  id: number; kind: "unknown_subscription" | "old_period_reversed" | "failed"; event_type: string; created_at: string;
  gateway_payment_id: string | null; gateway_subscription_id: string | null; amount_cents: number | null;
}

/** Pagamentos sem conta conhecida, estorno de período antigo ou com falha ao gravar. Só para financeiro e administradores (o banco confere). */
export async function listBillingAlerts(supabase: SupabaseClient): Promise<BillingAlert[]> {
  const { data, error } = await supabase.rpc("admin_billing_alerts");
  if (error) throw new Error(error.message);
  return data as BillingAlert[];
}
