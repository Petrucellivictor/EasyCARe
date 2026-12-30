import "server-only";
import { integrations } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { dbErrorMessage } from "@/lib/validation";
import { cancelAtGateway, liveGatewaySubscriptions } from "./billing";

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
  let ids: string[];
  try {
    ids = await liveGatewaySubscriptions(admin, orgId);
    if (ids.length && !integrations.payments) return { error: "Esta conta tem cobrança no Asaas, mas a integração está desligada. Configure as credenciais antes de mudar o plano.", stopped: 0 };
    await cancelAtGateway(admin, ids);
  } catch (e) {
    console.error("[easycare] cancelamento no gateway", e instanceof Error ? e.message : e);
    return { error: "O Asaas não confirmou o cancelamento da cobrança, então o plano não mudou. Tente de novo em alguns minutos.", stopped: 0 };
  }
  const { error } = await admin.rpc("change_plan_without_billing", { p_org: orgId, p_plan_code: planCode, p_canceled: ids, p_actor: actorId });
  if (error) {
    console.error("[easycare] cobrança cancelada, plano não alterado", orgId, error.message);
    return { error: `${ids.length ? "A cobrança foi cancelada, mas o plano ainda não mudou. " : ""}${blocked(error.message).error} Tente de novo.`, stopped: ids.length };
  }
  return { stopped: ids.length };
}
