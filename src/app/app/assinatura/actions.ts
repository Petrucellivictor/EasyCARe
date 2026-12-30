"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { integrations } from "@/lib/env";
import { changePlanStoppingBilling } from "@/lib/payments/change-plan";
import { cancelAtGateway } from "@/lib/payments/billing";
import { cancelSubscription, createCustomer, createSubscription, firstPaymentUrl } from "@/lib/payments/asaas";
import { dbErrorMessage } from "@/lib/validation";
import { todayIso } from "@/lib/format";
import type { Plan } from "@/lib/types";

const START_ERROR = "Não foi possível iniciar o pagamento agora. Tente novamente em instantes.";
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

  const admin = createAdminClient(); // papel conferido acima
  const { data: active, error: activeError } = await admin.from("gateway_checkouts").select("plan_id, billing_cycle").eq("org_id", ctx.org.id).eq("state", "active").maybeSingle();
  if (activeError) return { error: START_ERROR };
  if (active && active.plan_id === plan.id && active.billing_cycle === cycle && ctx.plan?.id === plan.id) return { error: "Este já é o plano e o ciclo atual da conta." };

  let url: string | null = null;
  let created: string | null = null;
  try {
    // Contratação anterior sem pagamento sai do gateway antes, para a pessoa não pagar duas.
    const { data: open, error: openError } = await admin.from("gateway_checkouts").select("gateway_subscription_id").eq("org_id", ctx.org.id).eq("state", "pending");
    if (openError) throw new Error(openError.message);
    await cancelAtGateway(admin, (open as { gateway_subscription_id: string }[]).map((o) => o.gateway_subscription_id));

    const customer = await createCustomer({ name: ctx.profile?.full_name || ctx.org.name, email: ctx.user.email!, cpfCnpj: doc, externalReference: ctx.org.id });
    const sub = await createSubscription({
      customer: customer.id, value: price / 100, cycle: cycle === "yearly" ? "YEARLY" : "MONTHLY", nextDueDate: todayIso(),
      description: `EasyCARe, plano ${plan.name} (${cycle === "yearly" ? "anual" : "mensal"})`, externalReference: `${ctx.org.id}:${plan.code}`,
    });
    created = sub.id;
    const { error } = await admin.from("gateway_checkouts").insert({
      gateway_subscription_id: sub.id, gateway_customer_id: customer.id, org_id: ctx.org.id, plan_id: plan.id, billing_cycle: cycle, amount_cents: price, created_by: ctx.user.id,
    });
    if (error) throw new Error(error.message);
    created = null;
    await ctx.supabase.from("organizations").update({ tax_id: doc }).eq("id", ctx.org.id);
    url = await firstPaymentUrl(sub.id);
  } catch (e) {
    console.error("[easycare] checkout", e);
    // Assinatura criada lá e não registrada aqui cobraria sem liberar o plano: desfaz.
    if (created) await cancelSubscription(created).catch((err: unknown) => console.error("[easycare] assinatura órfã no gateway", created, err));
    return { error: START_ERROR };
  }
  if (!url) return { ok: "Assinatura criada. A cobrança será enviada para o seu e-mail." };
  redirect(url);
}

/** Volta ao gratuito. A ordem protege quem paga: regras do plano, cancelamento confirmado no gateway e só então o plano muda. */
export async function downgradeToFree(): Promise<State> {
  const ctx = await getContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") return { error: "Apenas o titular ou administradores podem cancelar a assinatura." };
  const r = await changePlanStoppingBilling(ctx.org.id, "free", ctx.user.id);
  if (r.error) return r;
  revalidatePath("/app", "layout");
  return { ok: "Assinatura cancelada. Sua conta voltou ao plano Gratuito, sem perda de dados." };
}
