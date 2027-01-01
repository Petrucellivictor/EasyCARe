import type { Metadata } from "next";
import Link from "next/link";
import { Ban, CircleAlert, CircleCheck, Download, Search, Truck, Wrench } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { Card, EmptyState, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { UpgradeHint, UpgradePanel } from "@/components/fleet/Upgrade";
import { DriverView } from "@/components/fleet/DriverView";
import { FleetTable } from "@/components/fleet/FleetTable";
import { KpiStrip } from "@/components/fleet/KpiStrip";
import { MonthColumns } from "@/components/fleet/charts";
import { SERIES_COLORS } from "@/lib/fleet/chart-colors";
import { Plate } from "@/components/vehicle/Plate";
import { StatusBadge } from "@/components/maintenance/status";
import { hasFeature } from "@/lib/fleet/features";
import { monthLabels } from "@/lib/fleet/months";
import { SORTS, STATUS_FILTERS, availability, dashboardSchema, filterFleet, kpiSchema, matchesStatus, type FleetSort, type QueueItem, type StatusFilter } from "@/lib/fleet/dashboard";
import { formatKm, relativeDays } from "@/lib/format";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { VehicleType } from "@/lib/types";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Frota" };
const PAGE = 25;
const QUEUE = 7;
const STATUS_TEXT: Record<StatusFilter, string> = { attention: "Vencida ou urgente", overdue: "Vencida", urgent: "Urgente", soon: "Próxima", ok: "Em dia", none: "Sem plano ou sem histórico", available: "Disponível", workshop: "Na oficina", blocked: "Parado pelo checklist" };
const SORT_TEXT: Record<FleetSort, string> = { priority: "Mais urgente", name: "Nome", km: "Maior quilometragem", cost: "Maior custo em 12 meses", cost_km: "Maior custo por km" };
type Params = { q?: string; status?: string; tipo?: string; motorista?: string; ordem?: string; p?: string; fila?: string };

export default async function FleetPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = single(await searchParams);
  const ctx = await getContext();
  if (ctx.role === "driver") return <DriverView ctx={ctx} />;

  if (!hasFeature(ctx.plan, "fleet_dashboard")) {
    return (
      <>
        <PageHeader eyebrow={ctx.org.name} title="Frota" description="Acompanhe todos os veículos da conta em um só lugar." actions={<LinkButton href="/app/garagem" variant="secondary">Abrir a garagem</LinkButton>} />
        <UpgradePanel feature="fleet_dashboard" planName={ctx.plan?.name} role={ctx.role} />
      </>
    );
  }

  const manage = canManage(ctx.role);
  const withKpis = manage && hasFeature(ctx.plan, "kpis");
  const [dash, kpiRes] = await Promise.all([
    ctx.supabase.rpc("fleet_dashboard", { p_org: ctx.org.id }),
    withKpis ? ctx.supabase.rpc("fleet_kpis", { p_org: ctx.org.id }) : Promise.resolve(null),
  ]);
  const parsed = dashboardSchema.safeParse(dash.data);
  if (dash.error || !parsed.success) {
    console.error("[easycare] painel da frota", dash.error?.message ?? parsed.error?.issues[0]);
    return <><PageHeader eyebrow={ctx.org.name} title="Frota" /><Notice tone="error">Não foi possível carregar a frota. Recarregue a página em instantes.</Notice></>;
  }
  const { vehicles, queue, months } = parsed.data;
  const kpis = kpiRes ? kpiSchema.safeParse(kpiRes.data) : null;

  if (vehicles.length === 0) {
    return (
      <>
        <PageHeader eyebrow={ctx.org.name} title="Frota" />
        <EmptyState icon={<Truck className="size-6" />} title="Nenhum veículo ativo" description="Cadastre os veículos da conta para acompanhar vencimentos, custos e motoristas aqui."
          action={manage ? <LinkButton href="/app/veiculos/novo">Cadastrar veículo</LinkButton> : undefined} />
      </>
    );
  }

  const status = STATUS_FILTERS.find((s) => s === sp.status) ?? null;
  const sort = SORTS.find((s) => s === sp.ordem) ?? "priority";
  const types = [...new Set(vehicles.map((v) => v.vehicle_type))];
  const type = types.find((t) => t === sp.tipo) ?? null;
  const drivers = [...new Map(vehicles.filter((v) => v.driver_id).map((v) => [v.driver_id as string, v.driver_name ?? "Sem nome"])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const driver = sp.motorista === "none" || drivers.some(([id]) => id === sp.motorista) ? sp.motorista : null;
  const rows = filterFleet(vehicles, { q: sp.q, status, type, driver, sort });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(sp.p)) || 1));
  const filtered = Boolean(sp.q?.trim() || status || type || driver);
  const href = (o: Partial<Params>, hash = "#veiculos") => {
    const merged: Params = { q: sp.q, status: status ?? undefined, tipo: type ?? undefined, motorista: driver ?? undefined, ordem: sort === "priority" ? undefined : sort, ...o };
    const qs = new URLSearchParams(Object.entries(merged).filter((e): e is [string, string] => Boolean(e[1])));
    return `/app/frota${qs.size ? `?${qs}` : ""}${hash}`;
  };

  const attention = vehicles.filter((v) => matchesStatus(v, "attention")).length;
  const count = (a: ReturnType<typeof availability>) => vehicles.filter((v) => availability(v) === a).length;
  const allQueue = sp.fila === "tudo";
  const hasCosts = months.some((m) => m.labor_cents + m.parts_cents + m.fuel_cents > 0);

  return (
    <>
      <PageHeader eyebrow={ctx.org.name} title="Frota" description={<><span className="num">{vehicles.length}</span> {vehicles.length === 1 ? "veículo ativo" : "veículos ativos"}. O que está vencido aparece primeiro.</>}
        actions={manage && hasFeature(ctx.plan, "report_export") ? <a href="/app/frota/exportar" download className={buttonClass("secondary")}><Download className="size-4" aria-hidden /> Exportar planilha</a> : undefined} />

      <section aria-label="Resumo" className="stagger mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile href={href({ status: "attention", p: undefined })} label="Precisam de atenção" value={attention} hint="com item vencido ou urgente" icon={<CircleAlert className="size-5" />} tone={attention ? "text-status-overdue-ink bg-status-overdue/12" : "text-status-ok-ink bg-status-ok/12"} />
        <Tile href={href({ status: "available", p: undefined })} label="Disponíveis" value={count("available")} hint={`de ${vehicles.length} no total`} icon={<CircleCheck className="size-5" />} tone="text-status-ok-ink bg-status-ok/12" />
        <Tile href={href({ status: "workshop", p: undefined })} label="Na oficina" value={count("workshop")} hint="com ordem de serviço aberta" icon={<Wrench className="size-5" />} tone="text-brand-700 bg-brand-50" />
        <Tile href={href({ status: "blocked", p: undefined })} label="Parados" value={count("blocked")} hint="último checklist reprovado" icon={<Ban className="size-5" />} tone={count("blocked") ? "text-status-urgent-ink bg-status-urgent/12" : "text-slate-600 bg-slate-100"} />
      </section>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card className="flex min-w-0 flex-col p-5 sm:p-6" id="fila">
          <div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="text-lg font-bold">Resolver primeiro</h2>{queue.length > 0 && <span className="num text-sm text-slate-500">{queue.length === 300 ? "300 ou mais" : queue.length}</span>}</div>
          {queue.length === 0 ? (
            <div className="grid flex-1 place-items-center py-8 text-center"><div><CircleCheck className="mx-auto mb-3 size-8 text-status-ok-ink" aria-hidden /><p className="font-semibold">Nada vencido ou urgente</p><p className="mt-1 text-sm text-slate-500">Manutenções e prazos aparecem aqui quando chegar a hora.</p></div></div>
          ) : (
            <>
              <ul className="divide-y divide-slate-200">{(allQueue ? queue : queue.slice(0, QUEUE)).map((q) => <QueueRow key={`${q.kind}-${q.id}`} q={q} />)}</ul>
              {queue.length > QUEUE && <Link href={href({ fila: allQueue ? undefined : "tudo" }, "#fila")} scroll={false} className="mt-2 inline-flex min-h-11 items-center self-start text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">{allQueue ? "Mostrar menos" : `Ver todos os ${queue.length}`}</Link>}
            </>
          )}
        </Card>
        <Card className="min-w-0 p-5 sm:p-6">
          <h2 className="mb-3 text-lg font-bold">Custo por mês</h2>
          {hasCosts ? (
            <MonthColumns unit="brl" caption="Custo da frota por mês, últimos 12 meses"
              series={[{ key: "labor", label: "Mão de obra", color: SERIES_COLORS[0] }, { key: "parts", label: "Peças", color: SERIES_COLORS[1] }, { key: "fuel", label: "Combustível", color: SERIES_COLORS[2] }]}
              points={months.map((m) => ({ ...monthLabels(m.month), values: [m.labor_cents, m.parts_cents, m.fuel_cents] }))} />
          ) : <p className="py-8 text-center text-sm text-slate-500">Registre serviços ou abastecimentos para ver a evolução dos custos.</p>}
        </Card>
      </div>

      {manage && (withKpis
        ? kpis?.success ? <KpiStrip kpis={kpis.data} total={vehicles.length} /> : <div className="mb-6"><Notice tone="error">Não foi possível calcular os indicadores.</Notice></div>
        : <div className="mb-6"><UpgradeHint feature="kpis" /></div>)}

      <section id="veiculos" className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">Veículos</h2><span className="text-sm text-slate-500"><span className="num">{rows.length}</span> {filtered ? `de ${vehicles.length}` : ""}</span></div>
        <form action="/app/frota#veiculos" role="search" className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <label className="relative col-span-2 lg:col-span-3"><span className="sr-only">Buscar por modelo, placa ou motorista</span><Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" aria-hidden /><Input name="q" defaultValue={sp.q ?? ""} placeholder="Modelo, placa ou motorista" className="pl-10" maxLength={80} /></label>
          <Select name="status" className="lg:order-2" defaultValue={status ?? ""} aria-label="Situação"><option value="">Situação</option>{STATUS_FILTERS.map((s) => <option key={s} value={s}>{STATUS_TEXT[s]}</option>)}</Select>
          <Select name="tipo" className="lg:order-2" defaultValue={type ?? ""} aria-label="Tipo de veículo"><option value="">Tipo</option>{types.map((t: VehicleType) => <option key={t} value={t}>{VEHICLE_TYPE_LABEL[t]}</option>)}</Select>
          <Select name="motorista" className="lg:order-2" defaultValue={driver ?? ""} aria-label="Motorista"><option value="">Motorista</option><option value="none">Sem motorista</option>{drivers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select>
          <Select name="ordem" className="lg:order-2" defaultValue={sort} aria-label="Ordenar por">{SORTS.map((s) => <option key={s} value={s}>{SORT_TEXT[s]}</option>)}</Select>
          <div className="col-span-2 flex gap-2 lg:order-1 lg:col-span-1"><button className={buttonClass("primary", "min-h-12 flex-1")}>Filtrar</button>{filtered && <Link href="/app/frota#veiculos" className={buttonClass("ghost", "min-h-12")}>Limpar</Link>}</div>
        </form>
        {rows.length === 0 ? <EmptyState icon={<Search className="size-6" />} title="Nenhum veículo com esses filtros" action={<LinkButton href="/app/frota#veiculos" variant="secondary">Limpar filtros</LinkButton>} />
          : <FleetTable rows={rows.slice((page - 1) * PAGE, page * PAGE)} />}
        {pages > 1 && (
          <nav className="mt-4 flex items-center justify-between text-sm text-slate-500" aria-label="Páginas">
            <span>Página <span className="num">{page}</span> de <span className="num">{pages}</span></span>
            <span className="flex gap-2">{page > 1 && <Link href={href({ p: String(page - 1) })} className={buttonClass("secondary")}>Anterior</Link>}{page < pages && <Link href={href({ p: String(page + 1) })} className={buttonClass("secondary")}>Próxima</Link>}</span>
          </nav>
        )}
        <p className="mt-4 text-xs text-slate-500">Custos dos últimos 12 meses. O custo por km só aparece com pelo menos 30 dias e 300 km acompanhados por leituras de quilometragem.</p>
      </section>
    </>
  );
}

function Tile({ href, label, value, hint, icon, tone }: { href: string; label: string; value: number; hint: string; icon: React.ReactNode; tone: string }) {
  return (
    <Link href={href} className="card card-hover block p-4 sm:p-5">
      <span className="flex items-start justify-between gap-2 text-sm text-slate-600"><span className="leading-snug">{label}</span><span className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone}`} aria-hidden>{icon}</span></span>
      <span className="num mt-2 block text-[30px] leading-none font-semibold tracking-tight">{value}</span>
      <span className="mt-2 block text-xs text-slate-500">{hint}</span>
    </Link>
  );
}

function QueueRow({ q }: { q: QueueItem }) {
  const when = q.days != null ? relativeDays(q.days) : q.km != null ? (q.km < 0 ? `${formatKm(-q.km)} além do limite` : `faltam ${formatKm(q.km)}`) : "";
  return (
    <li>
      <Link href={`/app/veiculos/${q.vehicle_id}?aba=${q.kind === "deadline" ? "prazos" : "manutencoes"}`} className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-slate-50">
        <Plate plate={q.plate} size="sm" className="max-sm:hidden" />
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{q.title}</span><span className="block truncate text-xs text-slate-500">{q.vehicle}{q.plate ? <span className="num sm:hidden"> · {q.plate}</span> : null}{when ? ` · ${when}` : ""}</span></span>
        <StatusBadge status={q.status} />
      </Link>
    </li>
  );
}
