import type { Metadata } from "next";
import { Download } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { MonthColumns } from "@/components/fleet/charts";
import { SERIES_COLORS } from "@/lib/fleet/chart-colors";
import { Tabs } from "@/components/ui/Tabs";
import { Card, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { PERIODS, financeSchema, growthSchema, parsePeriod, snapshotSchema } from "@/lib/fleet/admin-reports";
import { monthLabels } from "@/lib/fleet/months";
import { integrations } from "@/lib/env";
import { formatBRL, formatNumber } from "@/lib/format";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Relatórios" };
const METRICS = [
  ["active_users", "Pessoas ativas"], ["users", "Novas pessoas"], ["vehicles", "Novos veículos"], ["records", "Serviços registrados"], ["appointments", "Agendamentos"], ["workshops", "Novas oficinas"],
] as const;

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ meses?: string }> }) {
  const months = parsePeriod((single(await searchParams)).meses);
  const ctx = await requireStaff(["admin", "finance"]);
  const [g, f, s] = await Promise.all([ctx.supabase.rpc("admin_growth_report", { p_months: months }), ctx.supabase.rpc("admin_finance_report", { p_months: months }), ctx.supabase.rpc("admin_revenue_snapshot")]);
  const growth = growthSchema.safeParse(g.data), finance = financeSchema.safeParse(f.data), snap = snapshotSchema.safeParse(s.data);
  const header = (
    <PageHeader title="Relatórios" description="Crescimento e receita da plataforma, sem dados de demonstração."
      actions={<><a href={`/admin/relatorios/exportar?tipo=crescimento&meses=${months}`} download className={buttonClass("secondary")}><Download className="size-4" aria-hidden /> Crescimento</a><a href={`/admin/relatorios/exportar?tipo=financeiro&meses=${months}`} download className={buttonClass("secondary")}><Download className="size-4" aria-hidden /> Financeiro</a></>} />
  );
  if (!growth.success || !finance.success || !snap.success) return <>{header}<Notice tone="error">Não foi possível carregar os relatórios. Recarregue a página.</Notice></>;
  const r = snap.data;
  const received = finance.data.reduce((a, m) => a + m.received_cents, 0), overdue = finance.data.reduce((a, m) => a + m.overdue_cents, 0);
  const hasMoney = finance.data.some((m) => m.received_cents + m.overdue_cents > 0);
  return (
    <>
      {header}
      <section aria-label="Situação de hoje" className="card mb-8 p-5 sm:p-6">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
          {([["Receita mensal recorrente", formatBRL(r.mrr_cents), "preço de tabela, anual dividido por 12"], ["Assinaturas ativas", formatNumber(r.active), r.manual > 0 ? `${r.manual} sem cobrança automática` : "todas com cobrança automática"],
            ["Com pagamento atrasado", formatNumber(r.past_due), `${r.trialing} em teste, ${r.canceled} canceladas ou expiradas`], ["Entraram em 30 dias", formatNumber(r.signed_in_30d), "pessoas com login recente"]] as const).map(([label, value, hint]) => (
            <div key={label}><dt className="text-[15px] text-slate-600">{label}</dt><dd className="num mt-1 text-[26px] leading-none font-bold sm:text-[32px]">{value}</dd><dd className="mt-1.5 text-sm text-slate-600">{hint}</dd></div>
          ))}
        </dl>
      </section>
      <Tabs label="Período" active={String(months)} items={PERIODS.map((p) => ({ key: String(p), href: `/admin/relatorios?meses=${p}`, label: `${p} meses` }))} />
      <Card className="mb-6 p-5 sm:p-6">
        <h2 className="text-[22px] font-bold">Pagamentos por mês</h2>
        <p className="mt-1 mb-5 text-sm text-slate-600">No período: <b className="num text-ink">{formatBRL(received)}</b> recebidos e <b className="num text-ink">{formatBRL(overdue)}</b> vencidos e ainda em aberto.</p>
        {hasMoney ? <MonthColumns unit="brl" caption="Pagamentos recebidos e vencidos por mês" series={[{ key: "r", label: "Recebidos", color: SERIES_COLORS[1] }, { key: "o", label: "Vencidos em aberto", color: SERIES_COLORS[2] }]} points={finance.data.map((m) => ({ ...monthLabels(m.month), values: [m.received_cents, m.overdue_cents] }))} />
          : <p className="py-6 text-sm text-slate-600">Nenhum pagamento no período.{integrations.payments ? "" : " A cobrança automática ainda não está configurada."}</p>}
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="text-[22px] font-bold">Crescimento por mês</h2>
        <div className="mt-4 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        {METRICS.map(([key, label]) => (
          <section key={key} className="min-w-0 border-t border-slate-200 pt-4"><h3 className="mb-1 text-[19px] font-bold">{label}</h3>
            {growth.data.some((m) => m[key] > 0) ? <MonthColumns unit="int" height={150} caption={`${label} por mês`} series={[{ key, label, color: SERIES_COLORS[0] }]} points={growth.data.map((m) => ({ ...monthLabels(m.month), values: [m[key]] }))} /> : <p className="py-6 text-sm text-slate-600">Nada registrado no período.</p>}
          </section>
        ))}
        </div>
      </Card>
      <Card className="mt-6 space-y-2 p-5 text-sm text-slate-600 sm:p-6">
        <h2 className="text-base font-bold text-ink">Como calculamos</h2>
        <p><b>Pessoa ativa no mês:</b> quem registrou quilometragem, serviço, abastecimento, checklist, prazo ou veículo naquele mês. Só abrir o app não conta.</p>
        <p><b>Receita mensal recorrente:</b> preço de tabela das assinaturas pagas e ativas. Inclui planos definidos pela equipe sem cobrança automática, que não geram pagamento. Plano sem preço de tabela conta como zero.</p>
        <p><b>Recebido:</b> pelo mês do pagamento. <b>Vencido:</b> pelo mês do vencimento, só o que continua em aberto hoje.</p>
      </Card>
    </>
  );
}
