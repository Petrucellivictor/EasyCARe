import type { Metadata } from "next";
import Link from "next/link";
import { fetchAll } from "@/lib/paginate";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ChevronRight, CircleCheck } from "lucide-react";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { formatBRL, formatDateTime, formatNumber, nowMs, plural } from "@/lib/format";
import { describeAdminAudit } from "@/lib/admin-audit";
import { listBillingAlerts } from "@/lib/payments/alerts";
import { listRefunds, needsRefund } from "@/lib/payments/refunds";
import { integrations } from "@/lib/env";

export const metadata: Metadata = { title: "Admin" };
const DAY = 86_400_000;

/** Algo que espera a equipe. `n` nulo: a contagem falhou, e isso não pode parecer "nada pendente". */
interface Todo { name: string; n: number | null; one: string; many: string; detail: string; href: string; go: string; late?: boolean }

export default async function AdminHome() {
  const ctx = await requireStaff(["admin", "finance", "support", "moderator"]);
  const admin = createAdminClient();
  const count = async (table: string) => {
    const { count: c } = await admin.from(table).select("*", { count: "exact", head: true });
    return c ?? 0;
  };
  const [users, vehicles, workshops, records, listings, appts] = await Promise.all([
    count("profiles"), count("vehicles"), count("workshops"), count("maintenance_records"), count("vehicle_listings"), count("appointments"),
  ]);
  type S = { status: string; billing_cycle: string; canceled_at: string | null; cancel_at_period_end: boolean; subscription_plans: { code: string; price_monthly_cents: number; price_yearly_cents: number } };
  const all = await fetchAll<S>((from, to) => admin.from("subscriptions")
    .select("status, billing_cycle, canceled_at, cancel_at_period_end, subscription_plans(code, price_monthly_cents, price_yearly_cents)", { count: "exact" }).order("id").range(from, to).returns<S[]>());
  const paid = all.filter((s) => s.status === "active" && s.subscription_plans.code !== "free");
  // Quem cancelou usa até o fim do período pago, mas não é mais receita recorrente.
  const mrr = paid.filter((s) => !s.cancel_at_period_end).reduce((a, s) => a + (s.billing_cycle === "yearly" ? Math.round(s.subscription_plans.price_yearly_cents / 12) : s.subscription_plans.price_monthly_cents), 0);
  const { data: audit } = await admin.from("audit_logs").select("id, action, entity_type, created_at, actor_id").order("created_at", { ascending: false }).limit(10);
  const recent = (audit ?? []) as { id: number; action: string; entity_type: string; created_at: string; actor_id: string | null }[];
  const actors = [...new Set(recent.map((a) => a.actor_id).filter((x): x is string => !!x))];
  const { data: people } = actors.length ? await admin.from("profiles").select("id, full_name").in("id", actors) : { data: [] };
  const names = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name ?? "Sem nome"]));
  const role = ctx.profile?.platform_role;
  const may = (...roles: string[]) => role === "super_admin" || (role !== undefined && roles.includes(role));
  const waiting = async (q: PromiseLike<{ count: number | null; error: unknown }>) => { const r = await q; return r.error ? null : r.count ?? 0; };
  const rowsOf = (table: string) => admin.from(table).select("id", { count: "exact", head: true });
  const no = Promise.resolve(null);
  const [alerts, refunds, pendingWorkshops, docs, reports, requests, lateRequests] = await Promise.all([
    may("admin", "finance") ? listBillingAlerts(ctx.supabase).then((l) => l.length) : no,
    may("admin", "finance") ? listRefunds(ctx.supabase).then((l) => l.filter(needsRefund).length) : no,
    may("admin", "support") ? waiting(rowsOf("workshops").eq("status", "pending")) : no,
    may("admin", "moderator") ? waiting(rowsOf("vehicle_listings").eq("status", "pending_verification")) : no,
    may("admin", "moderator") ? waiting(rowsOf("listing_reports").eq("status", "open")) : no,
    may("admin", "support") ? waiting(rowsOf("data_subject_requests").in("status", ["open", "in_progress"])) : no,
    may("admin", "support") ? waiting(rowsOf("data_subject_requests").in("status", ["open", "in_progress"]).lte("created_at", new Date(nowMs() - 16 * DAY).toISOString())) : no,
  ]);
  const todos: Todo[] = [
    ...(may("admin", "finance") ? [
      { name: "Pagamentos para conferir", n: alerts, one: "pagamento precisa de conferência", many: "pagamentos precisam de conferência", detail: "Cobrança que chegou do Asaas e não fechou com nenhuma conta.", href: "/admin/assinaturas#conferir", go: "Ver em Assinaturas", late: true },
      { name: "Devoluções", n: refunds, one: "pagamento para devolver", many: "pagamentos para devolver", detail: "Recebido em assinatura cancelada ou paga em dobro.", href: "/admin/assinaturas#devolver", go: "Ver devoluções" },
    ] : []),
    ...(may("admin", "support") ? [{ name: "Pedidos LGPD", n: requests, one: "pedido LGPD sem resposta final", many: "pedidos LGPD sem resposta final", detail: lateRequests ? `${formatNumber(lateRequests)} ${plural(lateRequests, "passou", "passaram")} do prazo de 15 dias.` : "O prazo de resposta ao titular é de 15 dias.", href: "/admin/moderacao?aba=lgpd", go: "Responder", late: Boolean(lateRequests) }] : []),
    ...(may("admin", "moderator") ? [
      { name: "Denúncias de anúncios", n: reports, one: "denúncia de anúncio aberta", many: "denúncias de anúncios abertas", detail: "Decida se o anúncio sai do ar ou continua.", href: "/admin/moderacao?aba=denuncias", go: "Abrir denúncias" },
      { name: "Documentos de anúncios", n: docs, one: "anúncio espera a análise dos documentos", many: "anúncios esperam a análise dos documentos", detail: "O vendedor só publica depois da aprovação.", href: "/admin/classificados", go: "Analisar" },
    ] : []),
    ...(may("admin", "support") ? [{ name: "Oficinas em análise", n: pendingWorkshops, one: "oficina em análise", many: "oficinas em análise", detail: "Fora da busca e sem receber agendamentos até a aprovação.", href: "/admin/oficinas", go: "Analisar" }] : []),
  ];
  const open = todos.filter((t) => t.n);
  const clear = todos.filter((t) => t.n === 0);
  const failed = todos.filter((t) => t.n === null);
  const numbers: [string, string][] = [
    ["Receita recorrente mensal", formatBRL(mrr)], ["Assinaturas pagas ativas", formatNumber(paid.length)], ["Cancelamentos", formatNumber(all.filter((s) => s.canceled_at).length)], ["Usuários", formatNumber(users)],
    ["Veículos", formatNumber(vehicles)], ["Oficinas", formatNumber(workshops)], ["Manutenções registradas", formatNumber(records)], ["Agendamentos / anúncios", `${formatNumber(appts)} / ${formatNumber(listings)}`],
  ];
  const services: [string, boolean, string | null][] = [
    ["E-mail (Resend)", integrations.email, "RESEND_API_KEY e EMAIL_FROM"], ["Notificações push (VAPID)", integrations.push, "NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT"],
    ["Pagamentos (Asaas)", integrations.payments, "ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN"], ["Assistente de sintomas (Anthropic)", integrations.ai, "ANTHROPIC_API_KEY"], ["WhatsApp", false, null],
  ];
  return (
    <>
      <PageHeader title="Visão geral da plataforma" description={open.length ? "Comece pelo que espera a equipe." : undefined} />
      <div className="stagger space-y-5">
        <Card className="overflow-hidden">
          <h2 className="px-5 pt-5 pb-3 text-[22px] font-bold sm:px-6">Precisa da equipe</h2>
          {open.length > 0 && (
            <ul className="divide-y divide-slate-200 border-t border-slate-200">
              {open.map((t) => (
                <li key={t.name}>
                  <Link href={t.href} className="group grid min-h-20 grid-cols-[60px_minmax(0,1fr)] items-center gap-x-4 px-5 py-3 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:grid-cols-[72px_minmax(0,1fr)_auto] sm:px-6">
                    <span className={`num text-[30px] leading-none whitespace-nowrap sm:text-[36px] font-bold ${t.late ? "text-status-overdue-ink" : ""}`}>{formatNumber(t.n ?? 0)}</span>
                    <span className="min-w-0"><span className="block text-base font-semibold">{plural(t.n ?? 0, t.one, t.many)}</span><span className={`block text-[15px] ${t.late && t.name === "Pedidos LGPD" ? "font-medium text-status-overdue-ink" : "text-slate-600"}`}>{t.detail}</span></span>
                    <span className="inline-flex items-center gap-1 text-[15px] font-semibold text-brand-700 max-sm:col-start-2 max-sm:mt-1">{t.go} <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {clear.length > 0 && (
            <p className="flex items-start gap-2.5 border-t border-slate-200 px-5 py-4 text-[15px] text-slate-600 sm:px-6">
              <CircleCheck className="mt-0.5 size-[18px] shrink-0 text-status-ok-ink" aria-hidden />
              <span>{open.length || failed.length ? "Sem pendências em" : "Nada espera a equipe agora. Sem pendências em"} {clear.map((t) => t.name.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())).join(", ")}.</span>
            </p>
          )}
          {failed.length > 0 && <div className="border-t border-slate-200 p-4"><Notice tone="error">Não foi possível contar: {failed.map((t) => t.name).join(", ")}. Recarregue a página.</Notice></div>}
        </Card>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-5">
            <Card className="p-5 sm:p-6">
              <h2 className="text-[19px] font-bold">Números da plataforma</h2>
              <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-6 gap-y-5">
                {numbers.map(([label, value]) => <div key={label}><dt className="text-sm text-slate-600">{label}</dt><dd className="num mt-0.5 text-[26px] leading-tight font-semibold whitespace-nowrap">{value}</dd></div>)}
              </dl>
            </Card>
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-4 pb-2 sm:px-6">
                <h2 className="text-[19px] font-bold">Auditoria recente</h2>
                {may("admin") && <Link href="/admin/auditoria" className="link inline-flex min-h-11 items-center text-[15px]">Ver auditoria completa</Link>}
              </div>
              {recent.length === 0 ? <p className="border-t border-slate-200 px-5 py-5 text-[15px] text-slate-600 sm:px-6">Nenhuma ação registrada.</p> : (
                <ul className="divide-y divide-slate-200 border-t border-slate-200">{recent.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-5 py-3 sm:px-6"><span className="text-[15px] font-medium">{describeAdminAudit(a)}</span>
                    <span className="text-sm text-slate-600">{a.actor_id ? names.get(a.actor_id) ?? "Usuário removido" : "Sistema"} · <span className="num">{formatDateTime(a.created_at)}</span></span></li>
                ))}</ul>
              )}
            </Card>
          </div>
          <Card className="p-5">
            <h2 className="text-[19px] font-bold">Integrações</h2>
            <ul className="mt-1 divide-y divide-slate-200">
              {services.map(([n, ok, vars]) => (
                <li key={n} className="py-3 last:pb-0">
                  <p className="flex items-baseline justify-between gap-3 text-[15px]"><span className="font-medium">{n}</span>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold ${ok ? "text-status-ok-ink" : "text-slate-600"}`}><span aria-hidden className={`size-2 rounded-full ${ok ? "bg-status-ok" : "bg-status-none"}`} />{ok ? "Configurado" : "Desligado"}</span></p>
                  {!ok && <p className="mt-1 text-sm break-words text-slate-600">{vars ? `Para ligar, defina ${vars}.` : "Depende de contrato com a API oficial. Ainda não implementado."}</p>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
