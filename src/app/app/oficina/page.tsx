import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { canManageWorkshop, requireWorkshop } from "@/lib/workshop";
import { Card, LinkButton, Notice, buttonClass } from "@/components/ui/primitives";
import { ConfirmedNotice, ConfirmRequest } from "@/components/workshop/ConfirmRequest";
import { Plate } from "@/components/vehicle/Plate";
import { DayAgenda, type DaySlot } from "@/components/workshop/DayAgenda";
import { Yard, type YardOrder } from "@/components/workshop/Yard";
import { dayStartIso, OPEN_STATUSES, whenShort } from "@/components/workshop/order-stage";
import { WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, nowMs, plural, todayIso, vehicleLabel } from "@/lib/format";
import { waitLabel, waitLevel } from "@/lib/inbox";
import { mustData } from "@/lib/db-result";
import { requestedOptions, type CatalogName, type RequestedService } from "@/lib/workshop-requested";
import { respondAppointment, switchWorkshop } from "./actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Painel da oficina" };

const REQUESTS = 4, ORDERS = 60;
const V = "vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type, fuel)";
interface Request { id: string; created_at: string; requested_start: string; contact_name: string | null; description: string | null; catalog_ids: string[]; service_ids: string[]; vehicles: DaySlot["vehicles"] }
interface Month { month: string; delivered: number; revenue_cents: number }

export default async function WorkshopHome({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  const { nova } = single(await searchParams);
  const w = await requireWorkshop();
  const ws = w.workshop.id;
  const manage = canManageWorkshop(w.wsRole);
  const today = todayIso();
  const now = new Date(nowMs()).toISOString();
  const [from, to] = [dayStartIso(today), dayStartIso(today, 1)];
  const [requestRes, dayRes, nextRes, staleRes, orderRes, serviceRes, catalogRes, ratingRes, report] = await Promise.all([
    w.supabase.from("appointments").select(`id, created_at, requested_start, contact_name, description, catalog_ids, service_ids, ${V}`, { count: "exact" })
      .eq("workshop_id", ws).eq("status", "requested").order("created_at").limit(REQUESTS),
    w.supabase.from("appointments").select(`id, status, requested_start, confirmed_start, contact_name, ${V}`)
      .eq("workshop_id", ws).in("status", ["confirmed", "completed"]).gte("confirmed_start", from).lt("confirmed_start", to).order("confirmed_start").limit(50),
    w.supabase.from("appointments").select(`id, status, requested_start, confirmed_start, contact_name, ${V}`)
      .eq("workshop_id", ws).eq("status", "confirmed").gte("confirmed_start", to).order("confirmed_start").limit(3),
    w.supabase.from("appointments").select("id", { count: "exact", head: true }).eq("workshop_id", ws).eq("status", "confirmed").lt("confirmed_start", from),
    w.supabase.from("service_orders").select(`id, number, status, created_at, estimated_completion, ${V}, workshop_customers(name), service_order_status_history(created_at)`, { count: "exact" })
      .eq("workshop_id", ws).in("status", OPEN_STATUSES).order("created_at", { ascending: false }).limit(ORDERS)
      .order("created_at", { referencedTable: "service_order_status_history", ascending: false }).limit(1, { referencedTable: "service_order_status_history" }),
    w.supabase.from("workshop_services").select("id, name, catalog_id").eq("workshop_id", ws),
    w.supabase.from("maintenance_catalog").select("id, name"),
    w.supabase.rpc("workshop_ratings"),
    // Faturamento só para responsável e gerente (a função recusa os demais papéis).
    manage ? w.supabase.rpc("workshop_monthly_report", { p_ws: ws, p_months: 12 }) : null,
  ]);
  const requests = mustData(requestRes, "pedidos de horário") as unknown as Request[];
  const waiting = requestRes.count ?? requests.length;
  const day = mustData(dayRes, "agenda de hoje") as unknown as DaySlot[];
  const upcoming = mustData(nextRes, "próximos horários") as unknown as DaySlot[];
  if (staleRes.error) throw new Error("Falha ao consultar: horários sem registro");
  const stale = staleRes.count ?? 0;
  const orders = mustData(orderRes, "ordens em aberto") as unknown as YardOrder[];
  const open = orderRes.count ?? orders.length;
  const services = mustData(serviceRes, "serviços da oficina") as RequestedService[];
  const catalog = mustData(catalogRes, "itens de manutenção") as CatalogName[];
  const rating = ((ratingRes.data ?? []) as { workshop_id: string; avg_rating: number; review_count: number }[]).find((r) => r.workshop_id === ws);
  const arriving = day.filter((a) => a.status === "confirmed").length;
  const date = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${today}T12:00:00Z`));

  return (
    <>
      <header className="mb-6 flex animate-fade-up flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] text-slate-600 first-letter:uppercase">{date}</p>
          <h1 className="text-[32px] leading-[1.05] font-bold sm:text-[40px]">{w.workshop.name}</h1>
          <p className="mt-2 text-lg text-slate-700">
            {waiting + arriving + open === 0 ? "Nada na fila agora." : <>
              <b className="num font-bold text-ink">{open}</b> {plural(open, "veículo", "veículos")} no pátio, <b className="num font-bold text-ink">{arriving}</b> {plural(arriving, "chega", "chegam")} hoje e <b className="num font-bold text-ink">{waiting}</b> {plural(waiting, "pedido espera", "pedidos esperam")} resposta.</>}
          </p>
        </div>
        {/* Em telas largas, "Nova OS" já fica na barra do topo. */}
        <LinkButton href="/app/oficina/os/nova" className="lg:hidden">Abrir ordem de serviço</LinkButton>
      </header>
      {nova && <div className="mb-4"><Notice tone="success">Cadastro enviado. Avisaremos quando a análise for concluída.</Notice></div>}
      {w.workshop.status === "pending" && <div className="mb-4"><Notice tone="warn">Sua oficina está em análise. Ela ainda não aparece na busca e não recebe agendamentos. Aproveite para cadastrar serviços e equipe.</Notice></div>}
      {w.workshop.status === "suspended" && <div className="mb-4"><Notice tone="error">Oficina suspensa pela equipe EasyCARe. Entre em contato com o suporte.</Notice></div>}
      {w.workshops.length > 1 && (
        <form action={switchWorkshop} className="mb-5 flex flex-wrap items-center gap-2 text-[15px]">
          <span className="text-slate-600">Trocar de oficina:</span>
          {w.workshops.filter((m) => m.workshop_id !== ws).map((m) => (
            <button key={m.workshop_id} name="workshop_id" value={m.workshop_id} className={buttonClass("secondary")}>{m.workshops.name}</button>
          ))}
        </form>
      )}

      <div className="stagger space-y-7">
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-4 sm:px-6">
              <h2 className="text-[22px] font-bold">Agenda de hoje</h2>
              <Link href="/app/oficina/agenda" className="link inline-flex min-h-11 items-center text-[15px]">Ver agenda</Link>
            </div>
            <div className="px-5 pt-1 pb-4 sm:px-6">
              {day.length > 0 ? <DayAgenda slots={day} now={now} /> : (
                <div className="text-[15px] text-slate-600">
                  <p>Nenhum horário confirmado para hoje.</p>
                  {upcoming.length > 0 && (
                    <><p className="mt-3 font-semibold text-ink">Os próximos</p>
                      <ul className="mt-1 divide-y divide-slate-200">{upcoming.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"><span className="num w-full font-semibold text-ink first-letter:uppercase sm:w-44">{whenShort(a.confirmed_start ?? a.requested_start, today)}</span><span className="min-w-0 flex-1">{a.vehicles ? vehicleLabel(a.vehicles) : "Veículo"}</span><Plate plate={a.vehicles?.plate} hull={a.vehicles?.hull_registration} type={a.vehicles?.vehicle_type} size="sm" /></li>
                      ))}</ul></>
                  )}
                </div>
              )}
            </div>
            {stale > 0 && <Link href="/app/oficina/agenda" className="flex min-h-12 items-center gap-3 border-t border-slate-200 px-5 py-2.5 text-[15px] hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6"><span className="flex-1"><b className="num font-bold">{stale}</b> {plural(stale, "horário de dia anterior", "horários de dias anteriores")} sem registro de chegada ou falta</span><ChevronRight className="size-4 shrink-0 text-slate-500" aria-hidden /></Link>}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-4 pb-1 sm:px-6">
              <h2 className="text-[22px] font-bold">Pedidos aguardando resposta</h2>
              <Link href="/app/oficina/solicitacoes" className="link inline-flex min-h-11 items-center text-[15px]">Solicitações</Link>
            </div>
            <ConfirmedNotice />
            {requests.length === 0 ? <p className="px-5 pb-5 text-[15px] text-slate-600 sm:px-6">{w.workshop.status === "approved" ? "Nenhum pedido esperando. Quando um cliente pedir horário, você responde daqui." : "Os pedidos de horário chegam depois que a oficina for aprovada."}</p> : (
              <ul className="divide-y divide-slate-200 border-t border-slate-200">
                {requests.map((r) => {
                  const asked = requestedOptions(r, services, catalog).map((o) => o.label).join(", ") || r.description;
                  return (
                    <li key={r.id} className="px-5 py-4 sm:px-6">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="num text-[19px] leading-7 font-bold first-letter:uppercase">{whenShort(r.requested_start, today)}</p>
                          <p className="text-base font-medium">{r.vehicles ? vehicleLabel(r.vehicles) : "Veículo"}</p>
                        </div>
                        <Plate plate={r.vehicles?.plate} hull={r.vehicles?.hull_registration} type={r.vehicles?.vehicle_type} size="sm" className="mt-1" />
                      </div>
                      <p className="text-[15px] text-slate-600">{r.contact_name ?? "Cliente"}, pediu <span className={`num ${waitLevel(r.created_at) === "late" ? "font-semibold text-status-overdue-ink" : ""}`}>{waitLabel(r.created_at)}</span></p>
                      {asked && <p className="mt-1 line-clamp-2 text-[15px]">{asked}</p>}
                      <div className="mt-3 flex flex-wrap items-start gap-2">
                        <ConfirmRequest id={r.id} who={r.vehicles ? vehicleLabel(r.vehicles) : "O veículo"} action={respondAppointment} />
                        <LinkButton variant="ghost" href="/app/oficina/solicitacoes?aba=pedidos">Outro horário ou recusar</LinkButton>
                      </div>
                    </li>
                  );
                })}
                {waiting > requests.length && <li><Link href="/app/oficina/solicitacoes?aba=pedidos" className="flex min-h-12 items-center px-5 text-[15px] font-semibold text-brand-700 hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6">Ver os outros&nbsp;<span className="num">{waiting - requests.length}</span></Link></li>}
              </ul>
            )}
          </Card>
        </div>

        <Yard orders={orders} total={open} />

        <Business months={report && !report.error ? ((report.data ?? []) as Month[]) : null} manage={manage} rating={rating} status={w.workshop.status === "approved" ? null : WORKSHOP_STATUS_LABEL[w.workshop.status]} />
      </div>
    </>
  );
}

/** Números da oficina em uma faixa só, abaixo do trabalho do dia. */
function Business({ months, manage, rating, status }: { months: Month[] | null; manage: boolean; rating?: { avg_rating: number; review_count: number }; status: string | null }) {
  const cur = months?.at(-1), prev = months?.at(-2);
  const delta = cur && prev && Number(prev.revenue_cents) > 0 ? Math.round(((Number(cur.revenue_cents) - Number(prev.revenue_cents)) / Number(prev.revenue_cents)) * 100) : null;
  const max = Math.max(1, ...(months ?? []).map((m) => Number(m.revenue_cents)));
  const monthName = cur ? new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${cur.month}T00:00:00Z`)) : "este mês";
  const moved = (months ?? []).some((m) => Number(m.revenue_cents) > 0);
  return (
    <Card className="grid divide-y divide-slate-200 overflow-hidden md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] md:divide-x md:divide-y-0">
      {cur ? (
        <Link href="/app/oficina/relatorios" className="flex items-end gap-6 px-5 py-4 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] text-slate-600">Faturado em {monthName}</span>
            <span className="num block text-[26px] leading-tight font-bold">{formatBRL(Number(cur.revenue_cents))}</span>
            <span className="block text-[15px] text-slate-600"><span className="num">{cur.delivered}</span> {plural(cur.delivered, "serviço entregue", "serviços entregues")}{delta != null && <>, <span className="num">{delta >= 0 ? "+" : ""}{delta}%</span> sobre o mês anterior</>}</span>
          </span>
          {moved && <span className="flex h-14 w-40 shrink-0 items-end gap-1 max-sm:hidden" role="img" aria-label="Faturamento dos últimos 12 meses">
            {(months ?? []).map((m, k, all) => <span key={m.month} title={`${m.month.slice(5, 7)}/${m.month.slice(0, 4)}: ${formatBRL(Number(m.revenue_cents))}`} className={`flex-1 rounded-t-[3px] ${k === all.length - 1 ? "bg-accent-500" : "bg-slate-300"}`} style={{ height: `${Math.max(4, Math.round((Number(m.revenue_cents) / max) * 100))}%` }} />)}
          </span>}
          <ChevronRight className="mb-1 size-4 shrink-0 text-slate-500" aria-hidden />
        </Link>
      ) : <p className="px-5 py-4 text-[15px] text-slate-600 sm:px-6">{manage ? "Não foi possível carregar o faturamento agora. Atualize a página." : "O faturamento é visível para o responsável e os gerentes da oficina."}</p>}
      <div className="px-5 py-4 sm:px-6">
        <p className="text-[15px] text-slate-600">Avaliação dos clientes</p>
        {rating ? <p className="num text-[26px] leading-tight font-bold">{Number(rating.avg_rating).toLocaleString("pt-BR")}<span className="text-[15px] font-medium text-slate-600"> de 5</span></p> : <p className="text-base font-semibold">Sem avaliações ainda</p>}
        {rating ? <p className="text-[15px] text-slate-600"><span className="num">{rating.review_count}</span> {plural(rating.review_count, "avaliação", "avaliações")}</p> : <p className="text-[15px] text-slate-600">O cliente avalia depois da entrega.</p>}
        {status && <p className="mt-1 text-[15px] text-slate-600">Cadastro: <b className="font-semibold text-ink">{status.toLowerCase()}</b></p>}
      </div>
    </Card>
  );
}
