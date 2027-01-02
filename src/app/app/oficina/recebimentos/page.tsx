import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, HandCoins, Phone } from "lucide-react";
import { canReceive, requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { Pager, pageHref } from "@/components/ui/Pager";
import { Tabs } from "@/components/ui/Tabs";
import { Plate } from "@/components/vehicle/Plate";
import { SO_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, isoDay, plural, todayIso } from "@/lib/format";
import { diffDays } from "@/lib/maintenance/dates";
import { fetchAll } from "@/lib/paginate";
import { byMethod, netCents, PAYMENT_COLUMNS, PAYMENT_METHOD_LABEL, readMonth, shiftMonth, VOID_REASON_LABEL, type OrderPayment } from "@/lib/order-payments";
import { single } from "@/lib/search-params";
import type { ServiceOrderStatus, VehicleType } from "@/lib/types";

export const metadata: Metadata = { title: "Recebimentos" };
const PATH = "/app/oficina/recebimentos", PAGE = 50;
interface Open {
  id: string; number: number; status: ServiceOrderStatus; since: string; customer_name: string | null; customer_phone: string | null; make_name: string | null; model_name: string | null;
  plate: string | null; hull_registration: string | null; vehicle_type: VehicleType | null; total_cents: number; paid_cents: number; balance_cents: number;
}
type Paid = OrderPayment & { service_order_id: string; service_orders: { number: number; workshop_customers: { name: string } | null } | null };

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<{ aba?: string; mes?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const w = await requireWorkshop();
  const ws = w.workshop.id, today = todayIso();
  if (!canReceive(w.wsRole)) return <><PageHeader title="Recebimentos" /><Notice tone="info">Os recebimentos ficam disponíveis para responsável, gerentes e atendentes da oficina.</Notice></>;
  const done = sp.aba === "recebidos";
  const month = readMonth(sp.mes, today);
  const until = `${shiftMonth(month, 1)}-01`;
  const open = await fetchAll<Open>((from, to) => w.supabase.rpc("workshop_receivables", { p_ws: ws }, { count: "exact" }).order("since").order("id").range(from, to).then((r) => ({ ...r, data: r.data as Open[] | null })));
  const list = done ? await fetchAll<Paid>((from, to) => w.supabase.from("service_order_payments").select(`${PAYMENT_COLUMNS}, service_order_id, service_orders(number, workshop_customers(name))`, { count: "exact" })
    .eq("workshop_id", ws).gte("paid_on", `${month}-01`).lt("paid_on", until).order("paid_on", { ascending: false }).order("id").range(from, to).then((r) => ({ ...r, data: r.data as unknown as Paid[] | null }))) : [];
  const due = open.reduce((t, o) => t + o.balance_cents, 0);
  const size = done ? list.length : open.length, pages = Math.max(1, Math.ceil(size / PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(sp.p)) || 1));
  const cut = <T,>(rows: T[]) => rows.slice((page - 1) * PAGE, page * PAGE);
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
  const step = "grid size-11 place-items-center rounded-xl hover:bg-slate-100";

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Recebimentos" description="O que os clientes pagaram e o que falta receber. São anotações da oficina: o EasyCARe não cobra nem movimenta dinheiro." />
      <Tabs label="Recebimentos" active={done ? "recebidos" : "aberto"} items={[{ key: "aberto", href: PATH, label: "A receber", count: open.length }, { key: "recebidos", href: `${PATH}?aba=recebidos`, label: "Recebidos" }]} />
      {!done ? (open.length === 0 ? <EmptyState icon={<HandCoins />} title="Nada a receber" description="As ordens prontas ou entregues que ainda têm saldo aparecem aqui. O pagamento é registrado dentro de cada OS." /> : (
        <>
          <p className="mb-4 text-[15px] text-slate-600">Total a receber <b className="num ml-1 text-[32px] leading-none font-bold text-ink">{formatBRL(due)}</b> em <span className="num">{open.length}</span> {plural(open.length, "ordem", "ordens")}</p>
          <ul className="card divide-y divide-slate-200" aria-label="Ordens com saldo">
            {cut(open).map((o) => {
              const days = diffDays(isoDay(o.since) ?? today, today);
              return (
                <li key={o.id} className="grid gap-x-6 gap-y-1 px-4 py-4 text-[15px] sm:px-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-center">
                  <div className="min-w-0">
                    <Link href={`/app/oficina/os/${o.id}#pagamento`} className="link inline-flex min-h-11 items-center font-display text-lg font-semibold">OS #{o.number}, {o.customer_name ?? "cliente não informado"}</Link>
                    {o.vehicle_type ? <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><Plate plate={o.plate} hull={o.hull_registration} type={o.vehicle_type} size="sm" /><span>{o.make_name} {o.model_name}</span></p> : <p className="text-slate-600">O cliente retirou o acesso ao veículo</p>}
                  </div>
                  <div className="text-slate-600">
                    <p>{SO_STATUS_LABEL[o.status]}, {days <= 0 ? "pronta hoje" : <>pronta há <span className="num">{days}</span> {plural(days, "dia", "dias")}</>}</p>
                    {o.customer_phone && <a className="num link inline-flex min-h-11 items-center gap-2" href={`tel:${o.customer_phone}`}><Phone className="size-4" aria-hidden />{o.customer_phone}</a>}
                  </div>
                  <div className="md:text-right"><p className="num text-[22px] leading-tight font-bold">{formatBRL(o.balance_cents)}</p>{o.paid_cents > 0 && <p className="text-slate-600">de <span className="num">{formatBRL(o.total_cents)}</span></p>}</div>
                </li>
              );
            })}
          </ul>
        </>
      )) : (
        <>
          <nav aria-label="Mês" className="mb-4 flex items-center gap-1">
            <Link href={`${PATH}?aba=recebidos&mes=${shiftMonth(month, -1)}`} aria-label="Mês anterior" className={step}><ChevronLeft className="size-5" aria-hidden /></Link>
            <h2 className="min-w-40 text-center text-[19px] font-bold first-letter:uppercase">{monthName}</h2>
            {month < today.slice(0, 7) && <Link href={`${PATH}?aba=recebidos&mes=${shiftMonth(month, 1)}`} aria-label="Próximo mês" className={step}><ChevronRight className="size-5" aria-hidden /></Link>}
          </nav>
          {list.length === 0 ? <EmptyState icon={<HandCoins />} title="Nenhum pagamento neste mês" description="Registre os pagamentos dentro de cada ordem de serviço." /> : (
            <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
              <Card className="p-5 sm:p-6">
                <p className="text-[15px] text-slate-600">Recebido no mês</p>
                <p className="num mt-1 text-[32px] leading-none font-bold">{formatBRL(netCents(list))}</p>
                <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-[15px]">{byMethod(list).map((m) => <div key={m.method} className="contents"><dt className="text-slate-600">{PAYMENT_METHOD_LABEL[m.method]}</dt><dd className="num text-right font-medium">{formatBRL(m.cents)}</dd></div>)}</dl>
              </Card>
              <ul className="card divide-y divide-slate-200" aria-label="Pagamentos do mês">
                {cut(list).map((p) => (
                  <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 px-4 py-2.5 text-[15px] sm:px-6">
                    <div className="min-w-0"><Link href={`/app/oficina/os/${p.service_order_id}#pagamento`} className="link inline-flex min-h-11 items-center font-semibold">OS #{p.service_orders?.number}, {p.service_orders?.workshop_customers?.name ?? "cliente não informado"}</Link>
                      <p className="text-slate-600"><span className="num">{formatDate(p.paid_on)}</span>, {p.kind === "refund" && "devolvido ao cliente, "}{PAYMENT_METHOD_LABEL[p.method]}{p.voided_at && p.void_reason && <>. Anulado: {VOID_REASON_LABEL[p.void_reason].toLowerCase()}</>}</p></div>
                    <p className={`num text-[17px] font-semibold ${p.voided_at ? "text-slate-600 line-through" : ""}`}>{p.voided_at && <span className="sr-only">Anulado, </span>}{p.kind === "refund" && "- "}{formatBRL(p.amount_cents)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <Pager page={page} pages={pages} size={PAGE} total={size} href={(n) => pageHref(PATH, done ? { aba: "recebidos", mes: month } : {}, n)} />
    </>
  );
}
