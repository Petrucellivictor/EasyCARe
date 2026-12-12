import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ASAAS_STATUS, verifyWebhookToken, type AsaasWebhook } from "@/lib/payments/asaas";

/**
 * Webhook do Asaas. Idempotente (payment_webhook_events.unique(gateway,event_id)).
 * Pagamento confirmado → ativa o plano contratado (upgrade sem perda de dados).
 * Pagamento vencido → assinatura em atraso (past_due).
 */
export async function POST(request: NextRequest) {
  if (!verifyWebhookToken(request.headers.get("asaas-access-token"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as AsaasWebhook | null;
  if (!body?.id || !body.event) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const admin = createAdminClient();

  const { error: dupErr } = await admin.from("payment_webhook_events").insert({ gateway: "asaas", event_id: body.id, event_type: body.event, payload: body });
  if (dupErr?.code === "23505") {
    const { data: prev } = await admin.from("payment_webhook_events").select("processed_at").eq("gateway", "asaas").eq("event_id", body.id).single();
    if (prev?.processed_at) return NextResponse.json({ ok: true, duplicate: true });
    // reentrega de um evento que falhou antes: processa novamente
  }
  else if (dupErr) return NextResponse.json({ error: "storage" }, { status: 500 });

  try {
    const p = body.payment;
    if (p?.subscription) {
      // checkout iniciado pelo EasyCARe: event 'checkout_started' guarda org, plano e assinatura do gateway
      const { data: started } = await admin.from("subscription_events").select("org_id, metadata")
        .eq("event", "checkout_started").contains("metadata", { gateway_subscription_id: p.subscription })
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (started) {
        const meta = started.metadata as { plan_code: string; cycle: "monthly" | "yearly"; gateway_customer_id: string };
        const status = ASAAS_STATUS[p.status] ?? "pending";
        const { data: sub } = await admin.from("subscriptions").select("id").eq("org_id", started.org_id).in("status", ["trialing", "active", "past_due"]).maybeSingle();
        await admin.from("payments").upsert({
          org_id: started.org_id, subscription_id: sub?.id ?? null, amount_cents: Math.round(p.value * 100), status,
          method: p.billingType?.toLowerCase() ?? null, due_date: p.dueDate ?? null,
          paid_at: p.paymentDate || p.confirmedDate ? new Date(p.paymentDate ?? p.confirmedDate!).toISOString() : null,
          gateway: "asaas", gateway_payment_id: p.id, invoice_url: p.invoiceUrl ?? null,
        }, { onConflict: "gateway,gateway_payment_id" });

        if (body.event === "PAYMENT_CONFIRMED" || body.event === "PAYMENT_RECEIVED") {
          const { data: current } = await admin.from("subscriptions").select("id, gateway_subscription_id").eq("org_id", started.org_id).in("status", ["trialing", "active", "past_due"]).maybeSingle();
          if (current?.gateway_subscription_id !== p.subscription) {
            const { error } = await admin.rpc("change_org_plan", { p_org: started.org_id, p_plan_code: meta.plan_code });
            if (error) throw error;
          }
          const periodEnd = new Date();
          if (meta.cycle === "yearly") periodEnd.setFullYear(periodEnd.getFullYear() + 1); else periodEnd.setMonth(periodEnd.getMonth() + 1);
          await admin.from("subscriptions").update({
            status: "active", billing_cycle: meta.cycle, gateway: "asaas", gateway_customer_id: meta.gateway_customer_id,
            gateway_subscription_id: p.subscription, current_period_start: new Date().toISOString(), current_period_end: periodEnd.toISOString(),
          }).eq("org_id", started.org_id).in("status", ["trialing", "active", "past_due"]);
        } else if (body.event === "PAYMENT_OVERDUE") {
          await admin.from("subscriptions").update({ status: "past_due" }).eq("gateway_subscription_id", p.subscription);
        }
      }
    }
    await admin.from("payment_webhook_events").update({ processed_at: new Date().toISOString() }).eq("gateway", "asaas").eq("event_id", body.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    await admin.from("payment_webhook_events").update({ error: e instanceof Error ? e.message : String(e) }).eq("gateway", "asaas").eq("event_id", body.id);
    return NextResponse.json({ error: "processing" }, { status: 500 });
  }
}
