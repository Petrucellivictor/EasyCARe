import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { MonthColumns } from "@/components/fleet/charts";
import { SERIES_COLORS } from "@/lib/fleet/chart-colors";
import { Card, Notice, PageHeader, Stat, buttonClass } from "@/components/ui/primitives";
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
      <section aria-label="Situação de hoje" className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Receita mensal recorrente" value={formatBRL(r.mrr_cents)} hint="preço de tabela, anual dividido por 12" />
        <Stat label="Assinaturas ativas" value={formatNumber(r.active)} hint={r.manual > 0 ? `${r.manual} sem cobrança automática` : "todas com cobrança automática"} />
        <Stat label="Com pagamento atrasado" value={formatNumber(r.past_due)} hint={`${r.trialing} em teste, ${r.canceled} canceladas ou expiradas`} />
        <Stat label="Entraram em 30 dias" value={formatNumber(r.signed_in_30d)} hint="pessoas com login recente" />
      </section>
      <nav aria-label="Período" className="mb-5"><ul className="inline-flex gap-1 rounded-[14px] bg-slate-100 p-1">{PERIODS.map((p) => <li key={p}><Link href={`/admin/relatorios?meses=${p}`} scroll={false} aria-current={p === months ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-[10px] px-4 text-sm font-medium ${p === months ? "bg-panel text-ink shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-ink"}`}>{p} meses</Link></li>)}</ul></nav>
      <Card className="mb-6 p-5 sm:p-6">
        <h2 className="text-lg font-bold">Pagamentos por mês</h2>
        <p className="mt-1 mb-5 text-sm text-slate-500">No período: <b className="num text-ink">{formatBRL(received)}</b> recebidos e <b className="num text-ink">{formatBRL(overdue)}</b> vencidos e ainda em aberto.</p>
        {hasMoney ? <MonthColumns unit="brl" caption="Pagamentos recebidos e vencidos por mês" series={[{ key: "r", label: "Recebidos", color: SERIES_COLORS[1] }, { key: "o", label: "Vencidos em aberto", color: SERIES_COLORS[2] }]} points={finance.data.map((m) => ({ ...monthLabels(m.month), values: [m.received_cents, m.overdue_cents] }))} />
          : <p className="py-6 text-sm text-slate-500">Nenhum pagamento no período.{integrations.payments ? "" : " A cobrança automática ainda não está configurada."}</p>}
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        {METRICS.map(([key, label]) => (
          <Card key={key} className="min-w-0 p-5 sm:p-6"><h2 className="mb-1 font-bold">{label}</h2>
            {growth.data.some((m) => m[key] > 0) ? <MonthColumns unit="int" height={150} caption={`${label} por mês`} series={[{ key, label, color: SERIES_COLORS[0] }]} points={growth.data.map((m) => ({ ...monthLabels(m.month), values: [m[key]] }))} /> : <p className="py-6 text-sm text-slate-500">Nada registrado no período.</p>}
          </Card>
        ))}
      </div>
      <Card className="mt-6 space-y-2 p-5 text-sm text-slate-600 sm:p-6">
        <h2 className="text-base font-bold text-ink">Como calculamos</h2>
        <p><b>Pessoa ativa no mês:</b> quem registrou quilometragem, serviço, abastecimento, checklist, prazo ou veículo naquele mês. Só abrir o app não conta.</p>
        <p><b>Receita mensal recorrente:</b> preço de tabela das assinaturas pagas e ativas. Inclui planos definidos pela equipe sem cobrança automática, que não geram pagamento. Plano sem preço de tabela conta como zero.</p>
        <p><b>Recebido:</b> pelo mês do pagamento. <b>Vencido:</b> pelo mês do vencimento, só o que continua em aberto hoje.</p>
      </Card>
    </>
  );
}
