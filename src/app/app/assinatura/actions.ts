"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { integrations } from "@/lib/env";
import { cancelSubscription, createCustomer, createSubscription, firstPaymentUrl } from "@/lib/payments/asaas";
import { dbErrorMessage } from "@/lib/validation";
import { todayIso } from "@/lib/format";
import type { Plan } from "@/lib/types";

type State = { error?: string; ok?: string } | undefined;

function validCpfCnpj(v: string): boolean {
  const d = v.replace(/\D/g, "");
  if (d.length === 11) {
    if (/^(\d)\1+$/.test(d)) return false;
    const calc = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
  }
  if (d.length === 14) {
    if (/^(\d)\1+$/.test(d)) return false;
    const calc = (n: number) => { const w = n === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; const s = w.reduce((a, x, i) => a + x * Number(d[i]), 0); const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
  }
  return false;
}

export async function startCheckout(planCode: string, _: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") return { error: "Apenas o titular ou administradores podem alterar o plano." };
  if (!integrations.payments) return { error: "Pagamentos ainda não estão configurados na plataforma." };
  const { data: plan } = await ctx.supabase.from("subscription_plans").select("*").eq("code", planCode).eq("is_active", true).single<Plan>();
  if (!plan) return { error: "Plano indisponível." };
  const cycle = form.get("cycle") === "yearly" ? "yearly" : "monthly";
  const price = cycle === "yearly" ? plan.price_yearly_cents : plan.price_monthly_cents;
  if (price <= 0) return { error: "O preço deste plano ainda não foi definido." };
  if (plan.max_vehicles != null && ctx.vehicleCount > plan.max_vehicles) return { error: dbErrorMessage("PLAN_DOWNGRADE_BLOCKED") };
  const doc = String(form.get("cpf_cnpj") ?? "").replace(/\D/g, "");
  if (!validCpfCnpj(doc)) return { error: "CPF ou CNPJ inválido." };

  let url: string | null = null;
  try {
    const admin = createAdminClient();
    const customer = await createCustomer({ name: ctx.profile?.full_name || ctx.org.name, email: ctx.user.email!, cpfCnpj: doc, externalReference: ctx.org.id });
    const sub = await createSubscription({
      customer: customer.id, value: price / 100, cycle: cycle === "yearly" ? "YEARLY" : "MONTHLY", nextDueDate: todayIso(),
      description: `EasyCARe — plano ${plan.name} (${cycle === "yearly" ? "anual" : "mensal"})`, externalReference: `${ctx.org.id}:${plan.code}`,
    });
    const { data: current } = await admin.from("subscriptions").select("id").eq("org_id", ctx.org.id).in("status", ["trialing", "active", "past_due"]).single();
    await admin.from("subscription_events").insert({
      subscription_id: current!.id, org_id: ctx.org.id, event: "checkout_started", to_plan_id: plan.id, actor_id: ctx.user.id,
      metadata: { gateway: "asaas", gateway_subscription_id: sub.id, gateway_customer_id: customer.id, plan_code: plan.code, cycle },
    });
    await ctx.supabase.from("organizations").update({ tax_id: doc }).eq("id", ctx.org.id);
    url = await firstPaymentUrl(sub.id);
  } catch (e) {
    console.error("[easycare] checkout", e);
    return { error: "Não foi possível iniciar o pagamento agora. Tente novamente em instantes." };
  }
  if (!url) return { ok: "Assinatura criada. A cobrança será enviada para o seu e-mail." };
  redirect(url);
}

export async function downgradeToFree(): Promise<State> {
  const ctx = await getContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") return { error: "Apenas o titular pode cancelar a assinatura." };
  const admin = createAdminClient();
  const { data: sub } = await admin.from("subscriptions").select("id, gateway_subscription_id").eq("org_id", ctx.org.id).in("status", ["trialing", "active", "past_due"]).single();
  const { error } = await admin.rpc("change_org_plan", { p_org: ctx.org.id, p_plan_code: "free", p_actor: ctx.user.id });
  if (error) return { error: dbErrorMessage(error.message) };
  if (sub?.gateway_subscription_id) {
    try { await cancelSubscription(sub.gateway_subscription_id); } catch (e) { console.error("[easycare] cancelamento no gateway", e); }
    await admin.from("subscriptions").update({ gateway_subscription_id: null, canceled_at: new Date().toISOString() }).eq("id", sub.id);
  }
  revalidatePath("/app", "layout");
  return { ok: "Assinatura cancelada. Sua conta voltou ao plano Gratuito, sem perda de dados." };
}
