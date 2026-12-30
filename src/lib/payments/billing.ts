import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { integrations } from "@/lib/env";
import { cancelSubscription, findSubscriptions } from "./asaas";

const INTENT_TTL_MS = 2 * 86_400_000;

/**
 * Contratações sem resposta do gateway: procura a assinatura pela referência e a registra.
 * O que não aparecer fica aberto para a tarefa diária e, depois de dois dias, é dado como não criado.
 */
export async function reconcileIntents(admin: SupabaseClient, orgId?: string): Promise<{ linked: string[]; open: number }> {
  let q = admin.from("gateway_checkout_intents").select("id, created_at").eq("state", "open").order("created_at").limit(50);
  // Sem conta definida é a tarefa diária: não mexe em contratação que ainda pode estar em andamento.
  q = orgId ? q.eq("org_id", orgId) : q.lt("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const linked: string[] = [];
  let open = 0;
  for (const i of data as { id: string; created_at: string }[]) {
    const found = await findSubscriptions(i.id);
    for (const sub of found) {
      const { error: linkError } = await admin.rpc("link_checkout_intent", { p_intent: i.id, p_subscription: sub });
      if (linkError) throw new Error(linkError.message);
      linked.push(sub);
    }
    if (found.length) continue;
    if (Date.now() - Date.parse(i.created_at) > INTENT_TTL_MS) await closeIntent(admin, i.id);
    else open++;
  }
  return { linked, open };
}

/** O gateway não tem (ou não tem mais) assinatura para esta intenção. */
export async function closeIntent(admin: SupabaseClient, id: string): Promise<void> {
  const { error } = await admin.from("gateway_checkout_intents").update({ state: "failed", resolved_at: new Date().toISOString() }).eq("id", id).eq("state", "open");
  if (error) throw new Error(error.message);
}

/** Assinaturas da conta que ainda podem cobrar no gateway (inclui contratação sem pagamento e troca por confirmar). */
export async function liveGatewaySubscriptions(admin: SupabaseClient, orgId: string): Promise<string[]> {
  if (integrations.payments) await reconcileIntents(admin, orgId);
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
