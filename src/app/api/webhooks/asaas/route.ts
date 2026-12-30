import { after, NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyWebhookToken } from "@/lib/payments/asaas";
import { cancelSuperseded } from "@/lib/payments/billing";
import { toGatewayPayment, webhookSchema } from "@/lib/payments/webhook";

/**
 * Webhook do Asaas. O evento é validado aqui e aplicado em uma única transação no
 * banco (apply_gateway_payment), que descarta repetidos e fora de ordem.
 * Falha ao gravar responde 500: o Asaas guarda o evento e reenvia.
 */
export async function POST(request: NextRequest) {
  if (!verifyWebhookToken(request.headers.get("asaas-access-token"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const payload: unknown = await request.json().catch(() => null);
  const parsed = webhookSchema.safeParse(payload);
  if (!parsed.success) {
    console.error("[easycare] webhook do Asaas fora do formato:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const event = parsed.data;
  try {
    const admin = createAdminClient();
    const { data: result, error } = await admin.rpc("apply_gateway_payment", { ...toGatewayPayment(event), p_payload: payload });
    if (error) {
      // A transação foi desfeita. Guarda o motivo para a equipe, sem marcar como processado.
      await admin.from("payment_webhook_events").upsert({ gateway: "asaas", event_id: event.id, event_type: event.event, payload, error: error.message.slice(0, 1000) }, { onConflict: "gateway,event_id" });
      throw new Error(error.message);
    }
    // Troca de plano paga: a assinatura antiga é encerrada depois da resposta, com nova tentativa na tarefa diária.
    if (result === "paid") after(() => cancelSuperseded(admin).catch((e: unknown) => console.error("[easycare] cancelamento de assinatura trocada", e)));
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    console.error("[easycare] webhook do Asaas não gravado:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "processing" }, { status: 500 });
  }
}
