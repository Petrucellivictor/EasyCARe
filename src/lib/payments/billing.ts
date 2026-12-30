import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { integrations } from "@/lib/env";
import { cancelSubscription } from "./asaas";

/** Assinaturas da conta que ainda podem cobrar no gateway (inclui contratação sem pagamento e troca por confirmar). */
export async function liveGatewaySubscriptions(admin: SupabaseClient, orgId: string): Promise<string[]> {
  const [checkouts, current] = await Promise.all([
    admin.from("gateway_checkouts").select("gateway_subscription_id").eq("org_id", orgId).neq("state", "canceled"),
    admin.from("subscriptions").select("gateway_subscription_id").eq("org_id", orgId).not("gateway_subscription_id", "is", null),
  ]);
  if (checkouts.error || current.error) throw new Error((checkouts.error ?? current.error)!.message);
  const rows = [...checkouts.data, ...current.data] as { gateway_subscription_id: string }[];
  return [...new Set(rows.map((r) => r.gateway_subscription_id))];
}

/** Cancela no gateway e só então registra. Uma falha interrompe: quem chama não muda o plano. */
export async function cancelAtGateway(admin: SupabaseClient, ids: string[]): Promise<void> {
  for (const id of ids) {
    await cancelSubscription(id);
    const { error } = await admin.rpc("confirm_gateway_cancellation", { p_subs: [id] });
    if (error) throw new Error(error.message);
  }
}

/** Encerra as assinaturas trocadas por outra. O que falhar fica pendente e volta no próximo evento ou na tarefa diária. */
export async function cancelSuperseded(admin: SupabaseClient): Promise<{ canceled: number; pending: number }> {
  if (!integrations.payments) return { canceled: 0, pending: 0 };
  const { data, error } = await admin.from("gateway_checkouts").select("gateway_subscription_id").eq("state", "superseded").order("created_at").limit(50);
  if (error) throw new Error(error.message);
  let canceled = 0;
  const rows = data as { gateway_subscription_id: string }[];
  for (const r of rows) {
    try { await cancelAtGateway(admin, [r.gateway_subscription_id]); canceled++; }
    catch (e) { console.error("[easycare] assinatura trocada ainda ativa no gateway", r.gateway_subscription_id, e instanceof Error ? e.message : e); }
  }
  return { canceled, pending: rows.length - canceled };
}
