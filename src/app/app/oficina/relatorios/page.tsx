import type { Metadata } from "next";
import { requireWorkshop, canManageWorkshop } from "@/lib/workshop";
import { Card, EmptyState, Notice, PageHeader, Stat } from "@/components/ui/primitives";
import { HorizontalBars, MonthlyBars } from "@/components/charts/Charts";
import { SO_STATUS_LABEL } from "@/lib/labels";
import { formatBRL } from "@/lib/format";
import type { ServiceOrderStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Relatórios da oficina" };
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
type Month = { month: string; delivered: number; revenue_cents: number; labor_cents: number; parts_cents: number };
type Item = { description: string; kind: "part" | "labor"; quantity: number; unit_price_cents: number; approval_status: "pending" | "approved" | "rejected"; service_orders: { status: ServiceOrderStatus } };

export default async function WorkshopReports() {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) {
    return (<><PageHeader title="Relatórios" /><Notice tone="info">Relatórios financeiros ficam disponíveis para o responsável e gerentes da oficina.</Notice></>);
  }
  const [rep, orders, items, ratings] = await Promise.all([
    w.supabase.rpc("workshop_monthly_report", { p_ws: w.workshop.id, p_months: 12 }),
    w.supabase.from("service_orders").select("status").eq("workshop_id", w.workshop.id).limit(5000),
    w.supabase.from("service_order_items").select("description, kind, quantity, unit_price_cents, approval_status, service_orders!inner(status, workshop_id)")
      .eq("service_orders.workshop_id", w.workshop.id).limit(10000),
    w.supabase.rpc("workshop_ratings"),
  ]);
  if (rep.error) return (<><PageHeader title="Relatórios" /><Notice tone="error">Não foi possível gerar o relatório agora.</Notice></>);

  const months = (rep.data ?? []) as Month[];
  const delivered = months.reduce((a, m) => a + m.delivered, 0);
  const revenue = months.reduce((a, m) => a + Number(m.revenue_cents), 0);
  const byStatus = new Map<ServiceOrderStatus, number>();
  for (const o of (orders.data ?? []) as { status: ServiceOrderStatus }[]) byStatus.set(o.status, (byStatus.get(o.status) ?? 0) + 1);
  const open = [...byStatus.entries()].filter(([s]) => s !== "delivered" && s !== "canceled").reduce((a, [, n]) => a + n, 0);
  const list = (items.data ?? []) as unknown as Item[];
  const approved = list.filter((i) => i.approval_status === "approved").length;
  const decided = approved + list.filter((i) => i.approval_status === "rejected").length;
  const top = new Map<string, number>();
  for (const i of list) if (i.approval_status === "approved" && i.service_orders.status === "delivered" && i.kind === "labor") {
    const key = i.description.trim();
    top.set(key, (top.get(key) ?? 0) + Math.round(i.quantity * i.unit_price_cents));
  }
  const topServices = [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, v]) => ({ label, value: v / 100 }));
  const rating = ((ratings.data ?? []) as { workshop_id: string; avg_rating: number; review_count: number }[]).find((r) => r.workshop_id === w.workshop.id);
  const chart = months.map((m) => { const d = new Date(`${m.month}T12:00:00`); return { label: `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, labor: Number(m.labor_cents) / 100, parts: Number(m.parts_cents) / 100 }; });
  const pipeline = (["received", "diagnosing", "awaiting_approval", "awaiting_parts", "in_service", "testing", "ready_for_pickup"] as ServiceOrderStatus[]).map((s) => ({ s, n: byStatus.get(s) ?? 0 }));
  const maxPipe = Math.max(1, ...pipeline.map((p) => p.n));

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Relatórios" description="Faturamento de OS entregues nos últimos 12 meses (itens aprovados, já com desconto), andamento das ordens e serviços que mais faturam." />
      <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Faturamento 12 meses" value={formatBRL(revenue)} />
        <Stat label="OS entregues" value={delivered} hint={`${open} em andamento agora`} />
        <Stat label="Ticket médio" value={delivered ? formatBRL(Math.round(revenue / delivered)) : "—"} />
        <Stat label="Aprovação de itens" value={decided ? `${Math.round((approved / decided) * 100)}%` : "—"} hint={rating ? `Nota ${rating.avg_rating.toLocaleString("pt-BR")} · ${rating.review_count} avaliação(ões)` : "Sem avaliações ainda"} />
      </div>
      {delivered === 0 && open === 0 ? (
        <div className="mt-6"><EmptyState title="Ainda sem movimento" description="Os relatórios aparecem assim que a oficina abrir e entregar ordens de serviço." /></div>
      ) : (
        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card className="p-5 sm:p-6">
            <h2 className="mb-1 text-lg font-semibold">Faturamento por mês</h2>
            <p className="mb-4 text-sm text-slate-500">Mão de obra e peças de OS entregues.</p>
            <MonthlyBars data={chart} />
          </Card>
          <Card className="p-5 sm:p-6">
            <h2 className="mb-4 text-lg font-semibold">Ordens em andamento</h2>
            <ul className="space-y-3">
              {pipeline.map(({ s, n }) => (
                <li key={s} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
                  <span>{SO_STATUS_LABEL[s]}</span><span className="num font-semibold">{n}</span>
                  <span className="col-span-2 h-2 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-600 transition-[width] duration-1000 ease-out-soft" style={{ width: `${(n / maxPipe) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="p-5 sm:p-6 lg:col-span-2">
            <h2 className="mb-4 text-lg font-semibold">Serviços que mais faturam</h2>
            {topServices.length === 0 ? <p className="text-sm text-slate-500">Sem serviços entregues no período.</p> : <HorizontalBars data={topServices} />}
          </Card>
        </div>
      )}
    </>
  );
}
