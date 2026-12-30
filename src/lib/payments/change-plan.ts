import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { integrations } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { dbErrorMessage } from "@/lib/validation";
import { cancelAtGateway, liveGatewaySubscriptions } from "./billing";

/** Encerra no gateway tudo o que ainda cobra a conta. Com erro, a cobrança e o plano seguem como estavam. */
async function stopBilling(admin: SupabaseClient, orgId: string): Promise<{ ids: string[]; error?: string }> {
  try {
    const ids = await liveGatewaySubscriptions(admin, orgId);
    if (ids.length && !integrations.payments) return { ids: [], error: "Esta conta tem cobrança no Asaas, mas a integração está desligada. Configure as credenciais antes de mudar o plano." };
    await cancelAtGateway(admin, ids);
    return { ids };
  } catch (e) {
    console.error("[easycare] cancelamento no gateway", e instanceof Error ? e.message : e);
    return { ids: [], error: "O Asaas não confirmou o cancelamento da cobrança, então o plano não mudou. Tente de novo em alguns minutos." };
  }
}

/**
 * Cancelamento pelo titular: a cobrança para agora e o plano vale até o fim do período pago.
 * `until` vazio quer dizer que não havia período pago e a conta já está no Gratuito.
 */
export async function cancelAtPeriodEnd(orgId: string, actorId: string): Promise<{ error?: string; until?: string | null }> {
  const admin = createAdminClient();
  const { ids, error: stopError } = await stopBilling(admin, orgId);
  if (stopError) return { error: stopError };
  const { data, error } = await admin.rpc("cancel_subscription_at_period_end", { p_org: orgId, p_canceled: ids, p_actor: actorId });
  if (error) {
    console.error("[easycare] cobrança cancelada, situação não registrada", orgId, error.message);
    return { error: `${ids.length ? "A cobrança foi cancelada, mas a situação do plano ainda não foi atualizada. " : ""}Tente de novo em alguns minutos.` };
  }
  return { until: data as string | null };
}

/**
 * Muda o plano sem cobrança, encerrando antes o que houver no gateway.
 * Chamar só depois de conferir o papel (titular/administrador da conta ou equipe financeira).
 * Se o gateway não confirmar, o plano e a cobrança ficam como estavam.
 */
export async function changePlanStoppingBilling(orgId: string, planCode: string, actorId: string): Promise<{ error?: string; stopped: number }> {
  const admin = createAdminClient();
  const blocked = (message: string) => {
    const m = /PLAN_DOWNGRADE_BLOCKED:\s*(.*)$/.exec(message);
    return { error: m ? `Não é possível mudar: ${m[1]}.` : dbErrorMessage(message), stopped: 0 };
  };
  const { data: reason, error: checkError } = await admin.rpc("plan_change_error", { p_org: orgId, p_plan_code: planCode });
  if (checkError) return blocked(checkError.message);
  if (typeof reason === "string") return blocked(reason);
  const { ids, error: stopError } = await stopBilling(admin, orgId);
  if (stopError) return { error: stopError, stopped: 0 };
  const { error } = await admin.rpc("change_plan_without_billing", { p_org: orgId, p_plan_code: planCode, p_canceled: ids, p_actor: actorId });
  if (error) {
    console.error("[easycare] cobrança cancelada, plano não alterado", orgId, error.message);
    return { error: `${ids.length ? "A cobrança foi cancelada, mas o plano ainda não mudou. " : ""}${blocked(error.message).error} Tente de novo.`, stopped: ids.length };
  }
  return { stopped: ids.length };
}
