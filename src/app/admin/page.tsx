import type { Metadata } from "next";
import Link from "next/link";
import { fetchAll } from "@/lib/paginate";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Card, Notice, PageHeader, Stat } from "@/components/ui/primitives";
import { formatBRL, formatDateTime, plural } from "@/lib/format";
import { describeAdminAudit } from "@/lib/admin-audit";
import { listBillingAlerts } from "@/lib/payments/alerts";
import { listRefunds, needsRefund } from "@/lib/payments/refunds";
import { integrations } from "@/lib/env";

export const metadata: Metadata = { title: "Admin" };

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
  const alerts = role === "admin" || role === "finance" || role === "super_admin" ? (await listBillingAlerts(ctx.supabase)).length : 0;
  const refunds = role === "admin" || role === "finance" || role === "super_admin" ? (await listRefunds(ctx.supabase)).filter(needsRefund).length : 0;
  return (
    <>
      <PageHeader title="Visão geral da plataforma" />
      {alerts > 0 && <div className="mb-5"><Notice tone="error"><span className="num">{alerts}</span> {plural(alerts, "pagamento precisa", "pagamentos precisam")} de conferência. <Link href="/admin/assinaturas#conferir" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Ver em Assinaturas</Link></Notice></div>}
      {refunds > 0 && <div className="mb-5"><Notice tone="warn"><span className="num">{refunds}</span> {plural(refunds, "pagamento para devolver", "pagamentos para devolver")}. <Link href="/admin/assinaturas#devolver" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Ver devoluções</Link></Notice></div>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Usuários" value={users} /><Stat label="Veículos" value={vehicles} /><Stat label="Oficinas" value={workshops} />
        <Stat label="Assinaturas pagas ativas" value={paid.length} /><Stat label="Receita recorrente mensal" value={formatBRL(mrr)} />
        <Stat label="Cancelamentos" value={all.filter((s) => s.canceled_at).length} /><Stat label="Manutenções registradas" value={records} />
        <Stat label="Agendamentos / anúncios" value={`${appts} / ${listings}`} />
      </div>
      <Card className="mt-6 p-5">
        <h2 className="mb-3 font-bold">Integrações</h2>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {([["E-mail (Resend)", integrations.email, "RESEND_API_KEY e EMAIL_FROM"], ["Notificações push (VAPID)", integrations.push, "NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT"],
            ["Pagamentos (Asaas)", integrations.payments, "ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN"], ["Assistente de sintomas (Anthropic)", integrations.ai, "ANTHROPIC_API_KEY"], ["WhatsApp", false, null]] as [string, boolean, string | null][]).map(([n, ok, vars]) => (
            <li key={n} className="rounded-xl bg-slate-50 px-3 py-2.5"><div className="flex justify-between gap-3"><span className="font-medium">{n}</span><span className={`shrink-0 ${ok ? "text-status-ok-ink" : "text-slate-600"}`}>{ok ? "Configurado" : "Desligado"}</span></div>
              {!ok && <p className="mt-1 text-xs break-words text-slate-500">{vars ? `Para ligar, defina ${vars}.` : "Depende de contrato com a API oficial. Ainda não implementado."}</p>}</li>
          ))}
        </ul>
      </Card>
      <Card className="mt-6 p-5">
        <h2 className="mb-1 font-bold">Auditoria recente</h2>
        {recent.length === 0 ? <p className="text-sm text-slate-500">Nenhuma ação registrada.</p> : (
          <ul className="divide-y divide-slate-200 text-sm">{recent.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5"><span className="font-medium">{describeAdminAudit(a)}</span>
              <span className="text-xs text-slate-500">{a.actor_id ? names.get(a.actor_id) ?? "Usuário removido" : "Sistema"} · <span className="num">{formatDateTime(a.created_at)}</span></span></li>
          ))}</ul>
        )}
      </Card>
    </>
  );
}
