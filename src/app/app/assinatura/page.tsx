import type { Metadata } from "next";
import { Check } from "lucide-react";
import { getContext } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { integrations } from "@/lib/env";
import { buttonClass, Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { formatBRL, formatDate, formatDateTime, formatLastDay, nowMs } from "@/lib/format";
import { PAYMENT_STATUS_LABEL } from "@/lib/labels";
import type { Plan } from "@/lib/types";
import { downgradeToFree, startCheckout } from "./actions";

export const metadata: Metadata = { title: "Assinatura" };

const FEATURE_LABEL: Record<string, string> = {
  maintenance_planning: "Planejamento de manutenção preventiva", notifications: "Notificações", history: "Histórico de manutenção",
  documents: "Documentos e anexos", sharing: "Compartilhamento entre membros", expense_reports: "Relatórios de gastos",
  family_permissions: "Permissões familiares", fleet_dashboard: "Painel de frota", drivers: "Gestão de motoristas",
  report_export: "Exportação de relatórios", kpis: "Indicadores de desempenho", audit: "Auditoria avançada",
  api: "Acesso à API",
};
/** O que o app entrega de verdade: relatórios de gastos valem para todos; suporte prioritário ainda não existe. */
const planFeatures = (features: Plan["features"]) =>
  Object.keys(FEATURE_LABEL).filter((k) => k === "expense_reports" || features[k]);

export default async function SubscriptionPage() {
  const ctx = await getContext();
  const [plansRes, subRes, storageRes, paymentsRes] = await Promise.all([
    ctx.supabase.from("subscription_plans").select("*").eq("is_active", true).eq("is_public", true).order("sort_order"),
    ctx.supabase.from("subscriptions").select("status, billing_cycle, current_period_end, gateway, plan_id, grace_until, cancel_at_period_end").eq("org_id", ctx.org.id).in("status", ["trialing", "active", "past_due"]).maybeSingle(),
    ctx.supabase.rpc("org_storage_used_bytes", { p_org: ctx.org.id }),
    ctx.supabase.from("payments").select("id, amount_cents, status, due_date, paid_at, invoice_url").eq("org_id", ctx.org.id).order("created_at", { ascending: false }).limit(12),
  ]);
  const plans = mustData(plansRes, "planos");
  const sub = mustData(subRes, "assinatura");
  const storage = mustData(storageRes, "armazenamento usado");
  const payments = mustData(paymentsRes, "pagamentos");
  const current = ctx.plan;
  const usedMb = Math.round(Number(storage ?? 0) / 1024 / 1024);
  // O banco já devolve o plano que vale agora: se difere do contratado, a carência acabou.
  const lapsed = Boolean(sub && current && sub.plan_id !== current.id);
  const ended = lapsed && sub?.cancel_at_period_end === true && sub.status === "active"; // cancelado e já terminado
  const suspended = lapsed && !ended;
  const endsOn = !lapsed && current?.code !== "free" && sub?.cancel_at_period_end && sub.current_period_end ? formatLastDay(sub.current_period_end) : null;
  const paidUntil = sub?.gateway && sub.status === "active" && sub.current_period_end && Date.parse(sub.current_period_end) > nowMs() ? formatLastDay(sub.current_period_end) : null;
  const isAdmin = ctx.role === "owner" || ctx.role === "admin";

  return (
    <>
      <PageHeader title="Assinatura" description="Planos para pessoas, famílias, empresas e frotas. A mudança de plano não apaga nenhum dado." />
      {suspended ? (
        <div className="mb-4"><Notice tone="error">O plano pago está suspenso por falta de pagamento, estorno ou contestação, e a conta está no Gratuito. Seus dados continuam guardados. Pague a fatura em aberto ou contrate de novo para liberar os recursos.</Notice></div>
      ) : ended ? (
        <div className="mb-4"><Notice tone="info">O período pago do plano cancelado terminou e a conta está no Gratuito. Seus dados continuam guardados. Contrate de novo quando quiser.</Notice></div>
      ) : endsOn ? (
        <div className="mb-4"><Notice tone="info">Assinatura cancelada: não haverá nova cobrança. O plano {current?.name} continua valendo até <span className="num">{endsOn}</span>. Depois a conta passa para o Gratuito, sem perda de dados.</Notice></div>
      ) : sub?.status === "past_due" && (
        <div className="mb-4"><Notice tone="warn">Há um pagamento em atraso. O plano continua valendo até {formatDateTime(sub.grace_until)}. Depois disso a conta passa para o Gratuito, sem perda de dados.</Notice></div>
      )}
      <div className="mb-8 grid gap-4 md:grid-cols-3">
        <Card className="p-5"><div className="text-sm text-slate-600">Plano atual</div><div className="mt-1 text-xl font-semibold">{current?.name}</div>
          <div className="mt-1 text-[13px] text-slate-500">{endsOn ? `Cancelada, vale até ${endsOn}` : current?.code !== "free" && sub?.current_period_end && !lapsed ? `Renova em ${formatDate(sub.current_period_end)}` : "Sem cobrança"}</div></Card>
        <Card className="p-5"><div className="text-sm text-slate-600">Veículos ativos</div><div className="num mt-1 text-xl font-semibold">{ctx.vehicleCount}{current?.max_vehicles != null ? ` / ${current.max_vehicles}` : ""}</div>
          {current?.max_vehicles != null && <div className="mt-2 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, (ctx.vehicleCount / current.max_vehicles) * 100)}%` }} /></div>}</Card>
        <Card className="p-5"><div className="text-sm text-slate-600">Armazenamento</div><div className="num mt-1 text-xl font-semibold">{usedMb} MB / {current?.storage_quota_mb} MB</div></Card>
      </div>

      {!integrations.payments && (
        <div className="mb-6"><Notice tone="info">O pagamento pelo app ainda não está disponível, por isso não dá para contratar um plano agora. Veja abaixo o que cada um inclui. Nada será cobrado.</Notice></div>
      )}

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {(plans as Plan[]).map((p, n, all) => {
          // Plano que contém tudo de outro menor mostra só o que acrescenta.
          const own = planFeatures(p.features), base = all.slice(0, n).findLast((q) => planFeatures(q.features).every((k) => own.includes(k)));
          const before = base ? planFeatures(base.features) : [];
          const isCurrent = p.id === current?.id;
          const priced = p.price_monthly_cents > 0 || p.price_yearly_cents > 0;
          return (
            <Card key={p.id} className={`flex flex-col p-5 ${isCurrent ? "ring-2 ring-brand-500" : ""}`}>
              <div className="flex items-center justify-between"><h2 className="text-lg font-bold">{p.name}</h2>{isCurrent && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[13px] text-white">Atual</span>}</div>
              <p className="mt-1 text-sm text-slate-600">{p.description}</p>
              <div className="mt-4">
                {p.code === "free" ? <div className="num text-2xl font-semibold">R$ 0</div>
                  : priced ? <><div className="num text-2xl font-semibold">{formatBRL(p.price_monthly_cents)}<span className="text-sm font-normal text-slate-500">/mês</span></div>
                    {p.price_yearly_cents > 0 && <div className="num text-[13px] text-slate-500">ou {formatBRL(p.price_yearly_cents)}/ano</div>}</>
                  : <div className="text-sm text-slate-500">Preço em definição</div>}
              </div>
              <div className="num mt-2 text-sm font-medium">{p.max_vehicles == null ? `A partir de ${p.min_vehicles} veículos` : p.min_vehicles > 0 ? `${p.min_vehicles} a ${p.max_vehicles} veículos` : `Até ${p.max_vehicles} veículos`}</div>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm text-slate-700">
                {base && <li className="font-semibold text-ink">Tudo do {base.name}, mais:</li>}
                {own.filter((k) => !before.includes(k)).map((k) => <li key={k} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-status-ok" />{FEATURE_LABEL[k]}</li>)}
                <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-status-ok" /><span><span className="num">{p.storage_quota_mb >= 1024 ? `${p.storage_quota_mb / 1024} GB` : `${p.storage_quota_mb} MB`}</span> para documentos</span></li>
                {integrations.ai && p.ai_monthly_limit > 0 && <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-status-ok" /><span><span className="num">{p.ai_monthly_limit}</span> consultas por mês ao assistente</span></li>}
              </ul>
              <div className="mt-5">
                {isCurrent && !endsOn && !(suspended && p.code === "free") ? null : p.code === "free" ? (
                  endsOn ? <p className="text-sm text-slate-600">Sua conta passa para este plano depois de <span className="num">{endsOn}</span>.</p> : isAdmin && (current?.code !== "free" || suspended) && (
                    <details>
                      <summary className={buttonClass("secondary", "w-full cursor-pointer list-none")}>Voltar ao Gratuito</summary>
                      <div className="mt-3 space-y-3 text-sm text-slate-700">
                        <p className="font-semibold">O que acontece ao confirmar:</p>
                        <ul className="list-disc space-y-1.5 pl-5">
                          {sub?.gateway && <li>A cobrança é cancelada no Asaas e não se renova.</li>}
                          {!suspended && (paidUntil ? <li>O plano {current?.name} continua até <span className="num">{paidUntil}</span>, o fim do período já pago. Depois a conta passa para o Gratuito.</li>
                            : <li>O plano {current?.name} termina na hora{sub?.status === "past_due" ? ", porque há pagamento em atraso" : ", porque não há período pago em andamento"}.</li>)}
                          <li>No Gratuito, os recursos dos planos pagos param de funcionar. Nenhum dado é apagado.</li>
                          {p.max_vehicles != null && ctx.vehicleCount > p.max_vehicles && <li>Você tem <span className="num">{ctx.vehicleCount}</span> veículos e o Gratuito aceita <span className="num">{p.max_vehicles}</span>. Eles continuam na conta, mas não dá para cadastrar outros.</li>}
                        </ul>
                        <ActionForm action={downgradeToFree} submitLabel="Confirmar e voltar ao Gratuito" pendingText="Cancelando…" variant="danger" submitClassName="w-full" />
                      </div>
                    </details>
                  )
                ) : isAdmin && integrations.payments && priced ? (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center rounded-xl bg-brand-600 text-sm font-medium text-white hover:brightness-110">{isCurrent ? "Contratar de novo" : `Contratar ${p.name}`}</summary>
                    <div className="mt-3">
                      <ActionForm action={startCheckout.bind(null, p.code)} submitLabel="Ir para pagamento" pendingText="Gerando cobrança…" submitClassName="w-full">
                        <Field label="CPF ou CNPJ do titular" htmlFor={`doc-${p.code}`}><Input id={`doc-${p.code}`} name="cpf_cnpj" autoComplete="off" autoCapitalize="characters" required /></Field>
                        <Field label="Ciclo" htmlFor={`cycle-${p.code}`}>
                          <Select id={`cycle-${p.code}`} name="cycle">{p.price_monthly_cents > 0 && <option value="monthly">Mensal</option>}{p.price_yearly_cents > 0 && <option value="yearly">Anual</option>}</Select>
                        </Field>
                        {endsOn && (isCurrent
                          ? <p className="text-sm text-slate-700">Você não perde nenhum dia: a primeira cobrança vence em <span className="num">{formatDate(sub?.current_period_end)}</span>, quando o período já pago termina. Sem esse pagamento, a conta passa para o Gratuito.</p>
                          : <label className="flex min-h-11 items-start gap-3 text-sm text-slate-700"><input type="checkbox" name="lose_days" required className="mt-0.5 size-5 shrink-0" /><span>Entendi: o plano {p.name} começa assim que o pagamento for confirmado, e os dias já pagos do plano {current?.name} (até <span className="num">{endsOn}</span>) não são devolvidos nem somados.</span></label>)}
                        <p className="text-[13px] text-slate-500">Pagamento seguro pelo Asaas (Pix, boleto ou cartão). O EasyCARe não armazena dados de cartão.</p>
                      </ActionForm>
                    </div>
                  </details>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>

      {payments.length > 0 && (
        <Card className="mt-8 p-5">
          <h2 className="mb-3 font-bold">Pagamentos</h2>
          <ul className="divide-y divide-slate-200 text-sm">
            {payments.map((p: { id: string; amount_cents: number; status: string; due_date: string | null; invoice_url: string | null }) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"><span className="num">{formatDate(p.due_date)}</span><span>{PAYMENT_STATUS_LABEL[p.status] ?? "Em análise"}</span>
                <span className="num">{formatBRL(p.amount_cents)}</span>{p.invoice_url && <a href={p.invoice_url} target="_blank" rel="noopener" className="link">Fatura</a>}</li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
