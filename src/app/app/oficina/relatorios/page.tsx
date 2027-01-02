import type { Metadata } from "next";
import Link from "next/link";
import { requireWorkshop, canManageWorkshop } from "@/lib/workshop";
import { Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { HorizontalBars, MonthlyBars } from "@/components/charts/Charts";
import { SO_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, plural } from "@/lib/format";
import { formatHours } from "@/lib/inbox";
import type { ServiceOrderStatus } from "@/lib/types";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Relatórios da oficina" };
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
type Month = { month: string; delivered: number; revenue_cents: number; labor_cents: number; parts_cents: number };
type Named = { name: string; cents: number; orders: number };
interface Insights {
  delivered: number;
  technicians: { name: string; delivered: number; avg_hours: number | null; labor_cents: number }[];
  parts: (Named & { quantity: number })[]; services: Named[];
  customers: { served: number; returning: number }; returning: { name: string; total: number; last_at: string }[];
  appointments: { requested: number; canceled_by_customer: number; canceled_by_workshop: number; declined: number; no_show: number };
  warranties: { active: number; expiring: number }; items: { approved: number; rejected: number }; pipeline: Partial<Record<ServiceOrderStatus, number>>;
}
const PERIODS = [30, 90, 365] as const;

export default async function WorkshopReports({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const { dias } = single(await searchParams);
  const days = PERIODS.find((d) => String(d) === dias) ?? 90;
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) {
    return (<><PageHeader title="Relatórios" /><Notice tone="info">Relatórios financeiros ficam disponíveis para o responsável e gerentes da oficina.</Notice></>);
  }
  const [rep, ins, ratings] = await Promise.all([
    w.supabase.rpc("workshop_monthly_report", { p_ws: w.workshop.id, p_months: 12 }),
    w.supabase.rpc("workshop_insights", { p_ws: w.workshop.id, p_days: days }),
    w.supabase.rpc("workshop_ratings"),
  ]);
  if (rep.error || ins.error) return (<><PageHeader title="Relatórios" /><Notice tone="error">Não foi possível gerar o relatório agora.</Notice></>);

  const months = (rep.data ?? []) as Month[];
  const delivered = months.reduce((a, m) => a + m.delivered, 0);
  const revenue = months.reduce((a, m) => a + Number(m.revenue_cents), 0);
  const x = ins.data as Insights;
  const open = Object.entries(x.pipeline).filter(([k]) => k !== "delivered" && k !== "canceled").reduce((a, [, n]) => a + n, 0);
  const decided = x.items.approved + x.items.rejected;
  const topServices = x.services.map((i) => ({ key: i.name, label: i.name, value: i.cents / 100 }));
  const rating = ((ratings.data ?? []) as { workshop_id: string; avg_rating: number; review_count: number }[]).find((r) => r.workshop_id === w.workshop.id);
  const chart = months.map((m) => { const d = new Date(`${m.month}T12:00:00`); return { label: `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, labor: Number(m.labor_cents) / 100, parts: Number(m.parts_cents) / 100 }; });
  const pipeline = (["received", "diagnosing", "awaiting_approval", "awaiting_parts", "in_service", "testing", "ready_for_pickup"] as ServiceOrderStatus[]).map((s) => ({ s, n: x.pipeline[s] ?? 0 }));
  const maxPipe = Math.max(1, ...pipeline.map((p) => p.n));

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Relatórios" description="Faturamento de OS entregues nos últimos 12 meses (itens aprovados, já com desconto), andamento das ordens, equipe, peças e clientes." />
      <dl className="card grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
        <div className="max-lg:col-span-2"><dt className="text-[15px] text-slate-600">Faturamento 12 meses</dt><dd className="num mt-1 text-[40px] leading-none font-bold">{formatBRL(revenue)}</dd></div>
        <Figure label="OS entregues" value={delivered} hint={`${open} em andamento agora`} />
        <Figure label="Ticket médio" value={delivered ? formatBRL(Math.round(revenue / delivered)) : "sem dados"} hint={delivered ? undefined : "Depois da primeira entrega"} />
        <Figure label="Aprovação de itens" value={decided ? `${Math.round((x.items.approved / decided) * 100)}%` : "sem dados"} hint={rating ? `Nota ${rating.avg_rating.toLocaleString("pt-BR")}, ${rating.review_count} ${plural(rating.review_count, "avaliação", "avaliações")}` : "Sem avaliações ainda"} />
      </dl>
      {delivered === 0 && open === 0 ? (
        <div className="mt-6"><EmptyState title="Ainda sem movimento" description="Os relatórios aparecem assim que a oficina abrir e entregar ordens de serviço." /></div>
      ) : (
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card className="p-5 sm:p-6">
            <h2 className="text-[22px] font-bold">Faturamento por mês</h2>
            <p className="mb-4 text-[15px] text-slate-600">Mão de obra e peças de OS entregues.</p>
            {revenue > 0 ? <MonthlyBars data={chart} /> : <p className="text-[15px] text-slate-600">O gráfico aparece depois da primeira OS entregue com itens aprovados.</p>}
          </Card>
          <Card className="p-5 sm:p-6">
            <h2 className="mb-4 text-[22px] font-bold">Ordens em andamento</h2>
            <ul className="space-y-3">
              {pipeline.map(({ s, n }) => (
                <li key={s} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-[15px]">
                  <span>{SO_STATUS_LABEL[s]}</span><span className="num font-semibold">{n}</span>
                  <span className="col-span-2 h-2 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-600 dark:bg-brand-400 transition-[width] duration-1000 ease-out-soft" style={{ width: `${(n / maxPipe) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      <div className="mt-10 mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 id="periodo" className="scroll-mt-24 text-[26px] font-bold">Atendimento no período</h2>
        <nav aria-label="Período" className="flex rounded-[10px] bg-slate-200 p-1">
          {PERIODS.map((d) => <Link key={d} href={`/app/oficina/relatorios?dias=${d}#periodo`} scroll={false} aria-current={d === days ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-lg px-4 text-[15px] font-semibold ${d === days ? "bg-panel text-ink" : "text-slate-700 hover:text-ink"}`}>{d === 365 ? "12 meses" : `${d} dias`}</Link>)}
        </nav>
      </div>
      <div className="card grid gap-px overflow-hidden bg-slate-200! lg:grid-cols-2">
        <section className="bg-panel p-5 sm:p-6">
          <h3 className="mb-1 text-[19px] font-bold">Produtividade por técnico</h3>
          <p className="mb-4 text-[15px] text-slate-600">OS entregues, mão de obra e tempo médio entre abrir e entregar.</p>
          {x.technicians.length === 0 ? <p className="text-[15px] text-slate-600">Nenhuma OS entregue no período.</p> : (
            <ul className="space-y-4 text-[15px]">{x.technicians.map((t) => (
              <li key={t.name}><div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{t.name}</span><span><span className="num font-semibold">{t.delivered}</span> {t.delivered === 1 ? "entrega" : "entregas"}</span></div>
                <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-600 dark:bg-brand-400" style={{ width: `${(t.delivered / Math.max(1, x.technicians[0].delivered)) * 100}%` }} /></span>
                <p className="mt-1 text-[13px] text-slate-600"><span className="num">{formatBRL(t.labor_cents)}</span> em mão de obra{t.avg_hours != null && <>, <span className="num">{formatHours(Number(t.avg_hours))}</span> por OS</>}</p></li>
            ))}</ul>
          )}
        </section>
        <section className="bg-panel p-5 sm:p-6">
          <h3 className="mb-1 text-[19px] font-bold">Clientes que voltam</h3>
          <p className="mb-4 text-[15px] text-slate-600"><span className="num">{x.customers.served}</span> {x.customers.served === 1 ? "cliente atendido" : "clientes atendidos"} no período{x.customers.served > 0 && <>, <strong className="num text-ink">{Math.round((x.customers.returning / x.customers.served) * 100)}%</strong> já tinham vindo antes</>}.</p>
          {x.returning.length === 0 ? <p className="text-[15px] text-slate-600">Quem fizer o segundo serviço aparece aqui.</p> : (
            <ul className="divide-y divide-slate-200 text-[15px]">{x.returning.map((c) => <li key={`${c.name}-${c.last_at}`} className="flex justify-between gap-3 py-2"><span className="font-medium">{c.name}</span><span className="text-slate-600"><span className="num">{c.total}</span> serviços, último em <span className="num">{formatDate(c.last_at)}</span></span></li>)}</ul>
          )}
        </section>
        <section className="bg-panel p-5 sm:p-6">
          <h3 className="mb-4 text-[19px] font-bold">Agendamentos perdidos</h3>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-2.5 text-[15px]">
            <dt>Pedidos recebidos</dt><dd className="num text-right font-semibold">{x.appointments.requested}</dd>
            <dt>Cancelados pelo cliente</dt><dd className="num text-right font-semibold">{x.appointments.canceled_by_customer}</dd>
            <dt>Cancelados pela oficina</dt><dd className="num text-right font-semibold">{x.appointments.canceled_by_workshop}</dd>
            <dt>Recusados pela oficina</dt><dd className="num text-right font-semibold">{x.appointments.declined}</dd>
            <dt>Cliente não compareceu</dt><dd className="num text-right font-semibold">{x.appointments.no_show}</dd>
          </dl>
        </section>
        <section className="bg-panel p-5 sm:p-6">
          <h3 className="mb-4 text-[19px] font-bold">Garantias em vigor</h3>
          <div className="flex items-end gap-8"><div><div className="num text-[32px] leading-none font-bold">{x.warranties.active}</div><p className="mt-1.5 text-[15px] text-slate-600">vigentes hoje</p></div><div><div className="num text-[32px] leading-none font-bold">{x.warranties.expiring}</div><p className="mt-1.5 text-[15px] text-slate-600">vencem em 30 dias</p></div></div>
          <Link href="/app/oficina/garantias" className="mt-4 inline-flex min-h-11 items-center text-[15px] link">Ver garantias</Link>
        </section>
        <div className="overflow-x-auto bg-panel p-5 focus-visible:-outline-offset-2 sm:p-6" role="region" aria-label="Peças mais usadas" tabIndex={0}>
          <h3 className="mb-3 text-[19px] font-bold">Peças mais usadas</h3>
          {x.parts.length === 0 ? <p className="text-[15px] text-slate-600">Nenhuma peça aprovada em OS entregue no período.</p> : (
            <table className="w-full text-[15px]"><thead className="text-left text-[13px] text-slate-600"><tr><th className="py-2 pr-2 font-semibold">Peça</th><th className="py-2 pr-2 text-right font-semibold">Qtd.</th><th className="py-2 pr-2 text-right font-semibold">OS</th><th className="py-2 text-right font-semibold">Total</th></tr></thead>
              <tbody className="divide-y divide-slate-200">{x.parts.map((i) => <tr key={i.name}><td className="py-2 pr-2">{i.name}</td><td className="num py-2 pr-2 text-right">{Number(i.quantity).toLocaleString("pt-BR")}</td><td className="num py-2 pr-2 text-right">{i.orders}</td><td className="num py-2 text-right">{formatBRL(i.cents)}</td></tr>)}</tbody></table>
          )}
        </div>
        <section className="bg-panel p-5 sm:p-6">
          <h3 className="mb-4 text-[19px] font-bold">Serviços que mais faturam</h3>
          {topServices.length === 0 ? <p className="text-[15px] text-slate-600">Sem serviços entregues no período.</p> : <HorizontalBars data={topServices} />}
        </section>
      </div>
    </>
  );
}

function Figure({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return <div><dt className="text-[15px] text-slate-600">{label}</dt><dd><span className="num mt-1 block text-[26px] leading-tight font-bold">{value}</span>{hint && <span className="block text-[15px] text-slate-600">{hint}</span>}</dd></div>;
}
