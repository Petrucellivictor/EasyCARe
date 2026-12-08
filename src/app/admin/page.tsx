import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Card, PageHeader, Stat } from "@/components/ui/primitives";
import { formatBRL, formatDate } from "@/lib/format";
import { integrations } from "@/lib/env";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminHome() {
  await requireStaff(["admin", "finance", "support", "moderator"]);
  const admin = createAdminClient();
  const count = async (table: string) => {
    const { count: c } = await admin.from(table).select("*", { count: "exact", head: true });
    return c ?? 0;
  };
  const [users, vehicles, workshops, records, listings, appts] = await Promise.all([
    count("profiles"), count("vehicles"), count("workshops"), count("maintenance_records"), count("vehicle_listings"), count("appointments"),
  ]);
  const { data: subs } = await admin.from("subscriptions").select("status, billing_cycle, canceled_at, subscription_plans(code, price_monthly_cents, price_yearly_cents)");
  type S = { status: string; billing_cycle: string; canceled_at: string | null; subscription_plans: { code: string; price_monthly_cents: number; price_yearly_cents: number } };
  const all = (subs ?? []) as unknown as S[];
  const paid = all.filter((s) => s.status === "active" && s.subscription_plans.code !== "free");
  const mrr = paid.reduce((a, s) => a + (s.billing_cycle === "yearly" ? Math.round(s.subscription_plans.price_yearly_cents / 12) : s.subscription_plans.price_monthly_cents), 0);
  const { data: audit } = await admin.from("audit_logs").select("action, entity_type, created_at, actor_id").order("created_at", { ascending: false }).limit(15);
  return (
    <>
      <PageHeader title="Visão geral da plataforma" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Usuários" value={users} /><Stat label="Veículos" value={vehicles} /><Stat label="Oficinas" value={workshops} />
        <Stat label="Assinaturas pagas ativas" value={paid.length} /><Stat label="Receita recorrente mensal" value={formatBRL(mrr)} />
        <Stat label="Cancelamentos" value={all.filter((s) => s.canceled_at).length} /><Stat label="Manutenções registradas" value={records} />
        <Stat label="Agendamentos / anúncios" value={`${appts} / ${listings}`} />
      </div>
      <Card className="mt-6 p-5">
        <h2 className="mb-3 font-semibold">Integrações</h2>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {[["E-mail transacional (Resend)", integrations.email], ["Push (VAPID)", integrations.push], ["Pagamentos (Asaas)", integrations.payments], ["WhatsApp", false]].map(([n, ok]) => (
            <li key={String(n)} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2"><span>{n}</span><span className={ok ? "text-status-ok-ink" : "text-slate-500"}>{ok ? "Configurado" : "Pendente"}</span></li>
          ))}
        </ul>
      </Card>
      <Card className="mt-6 p-5">
        <h2 className="mb-3 font-semibold">Auditoria recente</h2>
        <ul className="divide-y divide-slate-100 text-sm">{(audit ?? []).map((a: { action: string; entity_type: string; created_at: string; actor_id: string | null }, i: number) => (
          <li key={i} className="flex justify-between py-2"><span>{a.entity_type} · {a.action}</span><span className="num text-xs text-slate-500">{formatDate(a.created_at)} · {a.actor_id?.slice(0, 8) ?? "sistema"}</span></li>
        ))}</ul>
      </Card>
    </>
  );
}
