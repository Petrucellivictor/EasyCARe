/** Tela inicial do proprietário e do motorista. Recebe os dados já carregados (a página busca no Supabase). */
import Link from "next/link";
import { CalendarClock, ClipboardCheck, KeyRound, Plus, Wrench, Gauge, Wallet, ScrollText, FileText, MapPin, ChevronRight } from "lucide-react";
import { nextDue, type VehicleWithStatus } from "@/lib/queries";
import { Card, EmptyState, LinkButton, Notice } from "@/components/ui/primitives";
import { StatusBadge, StatusLegend } from "@/components/maintenance/status";
import { StatusLight } from "@/components/maintenance/StatusLight";
import { MaintenanceRoad } from "@/components/maintenance/MaintenanceRoad";
import { STATUS_SEVERITY } from "@/lib/maintenance/engine";
import { VehicleCard } from "@/components/vehicle/VehicleCard";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { Welcome } from "./Welcome";
import { FirstSteps } from "./FirstSteps";
import { MISSING_LAST, planGap, planGapHref, type FirstStepsState } from "./first-steps";
import { STATUS_STYLE } from "@/lib/labels";
import { deadlineStatus } from "@/lib/deadlines";
import { formatBRL, formatDate, formatKm, relativeDays, relativeKm, todayIso, vehicleLabel } from "@/lib/format";
import { compareDue, isUndated, weeklyKmHref } from "@/lib/maintenance/due";
import { vehicleNames } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";

export interface DashboardDeadline { id: string; title: string; due_on: string; vehicle_id: string; vehicleName: string }

export function Dashboard({ senha, firstName, vehicles, awaiting, monthSpend, canAddVehicle, deadlines = [], steps = null, driver = null }: {
  senha: boolean; firstName?: string; vehicles: VehicleWithStatus[]; awaiting: number; monthSpend: number; canAddVehicle: boolean; deadlines?: DashboardDeadline[]; steps?: FirstStepsState | null;
  /** Só para o papel motorista. `vehicles` já traz os dele; `shared`: sem atribuição, usa os da conta. `others`: quantos ficaram de fora. */
  driver?: { shared: boolean; others: number } | null;
}) {
  const todayStr = todayIso();
  const names = vehicleNames(vehicles);
  const nameOf = (v: { id: string }) => names.get(v.id) ?? "";
  const all = vehicles.flatMap((v) => v.schedules.filter((s) => s.is_enabled).map((s) => ({ ...s, vehicle: v })));
  const count = (st: string[]) => all.filter((s) => st.includes(s.status)).length;
  const next = nextDue(all);
  const nextVehicle = next ? all.find((s) => s === next)?.vehicle : null;
  const attention = all.filter((s) => ["overdue", "urgent", "soon"].includes(s.status))
    .sort(compareDue).slice(0, 8);
  const undated = all.some((s) => isUndated(s) && s.status !== "not_configured");
  const attnCount = count(["overdue", "urgent", "soon"]);
  // Sem intervalo e última realização não há previsão: isso não é "em dia".
  const gaps = vehicles.flatMap((v) => { const gap = planGap(v.schedules); return gap ? [{ vehicle: v, gap }] : []; });
  const noPlan = gaps.length;
  const noLast = gaps.filter((g) => g.gap.missing === "last").length;
  const noInterval = noPlan - noLast;
  const noPlanText = noInterval === vehicles.length ? "Plano não configurado" : noLast === vehicles.length ? MISSING_LAST : [
    noInterval && `${noInterval} ${noInterval === 1 ? "veículo" : "veículos"} sem plano configurado`,
    noLast && `${noLast} ${noLast === 1 ? "veículo" : "veículos"} sem a última realização`,
  ].filter(Boolean).join(" · ");
  // Quem já definiu o intervalo está mais perto da previsão: o atalho começa por ele.
  const firstGap = gaps.find((g) => g.gap.missing === "last") ?? gaps[0];
  const focus = [...vehicles].sort((a, b) => STATUS_SEVERITY[b.worst] - STATUS_SEVERITY[a.worst])[0];
  const stops = (focus?.schedules ?? [])
    .filter((s) => s.is_enabled && s.due_km != null && ["ok", "scheduled", "soon", "urgent", "overdue"].includes(s.status))
    .map((s) => ({ key: s.catalog_id, name: s.maintenance_catalog.name, dueKm: s.due_km as number, status: s.status }));
  const hero = nextVehicle ?? focus;
  const heroGap = hero && planGap(hero.schedules);
  const focusLast = focus?.schedules.find((s) => s.is_enabled && s.status === "needs_baseline");
  const heroNext = next && nextVehicle ? next : null;
  const heroUndated = heroNext && isUndated(heroNext);
  const windowPct = heroNext?.remaining_days != null ? Math.max(4, Math.min(100, Math.round(((30 - heroNext.remaining_days) / 30) * 100))) : null;
  const today = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date(`${todayIso()}T12:00:00`));
  const quick = [
    hero
      ? { href: `/app/veiculos/${hero.id}/checklist`, label: "Checklist", hint: "Antes de pegar a estrada", icon: ClipboardCheck }
      : { href: "/app/historico", label: "Histórico", hint: "Serviços registrados", icon: ScrollText },
    { href: !attnCount && noLast ? "/app/manutencoes?filtro=configurar" : "/app/manutencoes", label: "Manutenções", hint: attnCount ? `${attnCount} ${attnCount === 1 ? "pede" : "pedem"} atenção` : noPlan ? noPlanText : "Plano em dia", icon: Wrench, warn: attnCount > 0 },
    { href: "/app/agendamentos", label: "Orçamentos e OS", hint: awaiting ? `${awaiting} aguardando você` : "Nada aguardando", icon: FileText, warn: awaiting > 0 },
    { href: "/app/oficinas", label: "Oficinas", hint: "Encontrar e agendar", icon: MapPin },
  ];
  const lights = [
    { label: "Em dia", n: count(["ok", "scheduled"]), cls: "bg-status-ok" },
    { label: "Próximas", n: count(["soon", "urgent"]), cls: "bg-status-soon" },
    { label: "Vencidas", n: count(["overdue"]), cls: "bg-status-overdue" },
  ];

  const stepsVehicle = vehicles.find((v) => v.id === steps?.vehicleId);
  const stepsCard = steps && <FirstSteps state={steps} vehicleName={stepsVehicle && vehicleLabel(stepsVehicle)} />;

  return (
    <>
      {senha && <div className="mb-4"><Notice tone="success">Senha atualizada com sucesso.</Notice></div>}
      <header className="mb-6 flex animate-fade-up flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-500 first-letter:uppercase">{today}</p>
          <h1 className="mt-0.5 text-[30px] leading-tight font-extrabold tracking-[-0.025em] sm:text-[36px]">{firstName ? `Olá, ${firstName}` : "Sua garagem"}</h1>
          {vehicles.length > 0 && (
            <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${attnCount ? "bg-accent-50 text-accent-700" : noPlan ? "bg-slate-100 text-slate-600" : "bg-status-ok/12 text-status-ok-ink"}`}>
              <span aria-hidden className={`size-2 rounded-full ${attnCount ? "bg-accent-500" : noPlan ? "bg-status-none" : "bg-status-ok"}`} />
              {attnCount === 0 && noPlan ? noPlanText : attnCount === 0 ? "Nada pede atenção agora" : `${attnCount} ${attnCount === 1 ? "item pede" : "itens pedem"} atenção`}
            </span>
          )}
        </div>
        {vehicles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <LinkButton href={vehicles.length === 1 ? `/app/veiculos/${vehicles[0].id}?aba=visao#km` : "/app/garagem"} variant="secondary"><Gauge className="size-4" /> Atualizar km</LinkButton>
            <LinkButton href={vehicles.length === 1 ? `/app/veiculos/${vehicles[0].id}/registrar` : "/app/manutencoes"}><Plus className="size-4" /> Novo registro</LinkButton>
          </div>
        )}
      </header>

      {vehicles.length === 0 && driver?.others ? (
        <EmptyState icon={<KeyRound className="size-6" />} title="Nenhum veículo está atribuído a você"
          description="Peça ao gestor da conta para colocar você como motorista. O veículo aparece aqui assim que ele fizer isso."
          action={<LinkButton href="/app/garagem" variant="secondary">Ver os veículos da conta</LinkButton>} />
      ) : vehicles.length === 0 ? (
        <div className="space-y-5"><Welcome canAddVehicle={canAddVehicle} />{stepsCard}</div>
      ) : (
        <div className="stagger space-y-5">
          {stepsCard}
          {driver?.shared && <Notice>Nenhum veículo está atribuído a você. Estes são os veículos da conta.</Notice>}
          {hero && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <div className="flex flex-col gap-3">
              <Link href={`/app/veiculos/${hero.id}`} className="group relative flex flex-1 flex-col overflow-hidden rounded-[22px] bg-brand-950 p-5 pb-0 text-white ring-1 ring-white/[0.06] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_24px_50px_-28px_rgba(14,26,43,.8)] sm:p-6 sm:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#9fb0c8]">{hero === nextVehicle ? "Próxima manutenção" : driver?.shared ? "Veículo da conta" : "Seu veículo"}</p>
                    <h2 className="truncate text-xl font-extrabold">{hero.make_name} {hero.model_name}{hero.model_year ? ` ${hero.model_year}` : ""}</h2>
                    <p className="num mt-0.5 text-xs text-[#c8d3e3]">{[hero.plate, hero.current_km != null ? formatKm(hero.current_km) : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-brand-950"><span aria-hidden className={`size-2 rounded-full ${STATUS_STYLE[hero.worst].dot}`} />{STATUS_STYLE[hero.worst].short}</span>
                </div>
                {heroNext ? (
                  <div className="mt-4 rounded-[14px] border border-white/10 bg-white/[0.06] p-3">
                    <div className="flex items-center justify-between gap-3 text-sm"><b className="min-w-0 truncate">{heroNext.maintenance_catalog.name}</b>{" "}
                      <span className="num shrink-0 text-[#2ec4b6]">{heroNext.remaining_km != null && heroNext.due_by === "km" ? relativeKm(heroNext.remaining_km) : relativeDays(heroNext.remaining_days)}</span></div>
                    {windowPct != null && (
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.12]" role="img" aria-label={`Prevista para ${formatDate(heroNext.estimated_due_date)}`}>
                        <div className="h-full origin-left animate-[bar-grow_1s_var(--ease-out-soft)_both] rounded-full bg-gradient-to-r from-[#2ec4b6] to-[#7cc4f5]" style={{ width: `${windowPct}%` }} />
                      </div>
                    )}
                    {heroUndated ? <p className="mt-1.5 text-xs text-[#9fb0c8]">Por quilometragem. Sem a média semanal do veículo, não há data prevista.</p> : <p className="mt-1.5 text-xs text-[#9fb0c8]">Previsão: <span className="num">{formatDate(heroNext.estimated_due_date)}</span> · por {heroNext.due_by === "km" ? "quilometragem" : "tempo"}, o que vier primeiro</p>}
                  </div>
                ) : <p className="mt-4 text-sm text-[#9fb0c8]">{heroGap?.missing === "last" ? `${MISSING_LAST} de “${heroGap.itemName}” para ver a próxima parada.` : "Configure o plano de manutenção para ver a próxima parada."}</p>}
                <div className="relative mx-[-20px] mt-auto flex h-32 shrink-0 items-end pt-2 justify-center bg-[radial-gradient(60%_80%_at_50%_100%,rgba(46,196,182,.2),transparent)] sm:mx-[-24px]">
                  {hero.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
                    <img src={hero.photoUrl} alt="" className="h-28 w-[80%] rounded-t-[16px] object-cover" />
                  ) : <Silhouette type={hero.vehicle_type} tone="night" className="w-[78%] max-w-[340px] transition duration-500 ease-out-soft group-hover:translate-x-1" />}
                </div>
              </Link>
              {heroUndated && canAddVehicle && (
                <Link href={weeklyKmHref(hero.id)} className="card card-hover flex min-h-14 items-center gap-3 px-4 py-2.5">
                  <Gauge className="size-5 shrink-0 text-brand-700" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm font-bold">Informar a média semanal<span className="block text-xs font-normal text-slate-500">Com ela, estimamos a data da próxima manutenção</span></span>
                  <ChevronRight className="size-4 shrink-0 text-brand-700" aria-hidden />
                </Link>
              )}
              </div>
              <div>
                <h2 className="mb-3 text-lg font-extrabold">Acesso rápido</h2>
                <div className="grid grid-cols-2 gap-3">
                  {quick.map(({ href, label, hint, icon: Icon, warn }) => (
                    <Link key={href} href={href} className="card card-hover block p-4">
                      <span className={`grid size-11 place-items-center rounded-[14px] ${warn ? "bg-accent-50 text-accent-700" : "bg-slate-100 text-ink"}`}><Icon className="size-5" aria-hidden /></span>
                      <span className="mt-3 block font-bold">{label}</span>
                      <span className={`block text-xs ${warn ? "font-bold text-accent-700" : "text-slate-500"}`}>{hint}</span>
                    </Link>
                  ))}
                </div>
                <Card className="mt-3 flex items-center gap-4 p-4">
                  <span className="grid size-11 place-items-center rounded-[14px] bg-slate-100 text-ink"><Wallet className="size-5" aria-hidden /></span>
                  <div className="min-w-0 flex-1"><div className="text-xs text-slate-500">Gastos do mês · manutenção e combustível</div><div className="num text-lg font-semibold whitespace-nowrap">{formatBRL(monthSpend)}</div></div>
                  <Link href="/app/relatorios" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 text-sm font-bold text-brand-700"><span className="max-sm:sr-only">Relatórios</span> <ChevronRight className="size-4" aria-hidden /></Link>
                </Card>
              </div>
            </div>
          )}
          {focus && (
            <Card className="p-5 sm:p-6">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 className="text-lg font-extrabold">Próximas paradas do <VehicleName name={nameOf(focus)} /></h2>
                {focus.weekly_km_avg ? (
                  <span className="text-sm text-slate-500">Faixa clara: próximos 30 dias, cerca de <span className="num">{Math.round((focus.weekly_km_avg / 7) * 30).toLocaleString("pt-BR")}</span> km no seu ritmo</span>
                ) : <span className="text-sm text-slate-500">Sem a média semanal, mostramos só a distância.</span>}
              </div>
              {focus.current_km != null && stops.length > 0 ? (
                <MaintenanceRoad currentKm={focus.current_km} weeklyKm={focus.weekly_km_avg} stops={stops} />
              ) : focusLast ? (
                <p className="py-8 text-sm text-slate-500">Sem paradas por quilometragem ainda. {MISSING_LAST} de “{focusLast.maintenance_catalog.name}”.{canAddVehicle && <> <Link href={planGapHref(focus.id, { missing: "last", itemId: focusLast.catalog_id, itemName: focusLast.maintenance_catalog.name })} className="font-medium text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Informar agora</Link></>}</p>
              ) : (
                <p className="py-8 text-sm text-slate-500">Sem paradas por quilometragem ainda. Configure os intervalos em km no <Link href={`/app/veiculos/${focus.id}?aba=manutencoes`} className="font-medium text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">plano de manutenção</Link>.</p>
              )}
            </Card>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="p-5 sm:p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-extrabold">Precisa de atenção</h2><StatusLegend /></div>
              {attention.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  <p>{noPlan < vehicles.length ? undated ? "Nada pendente agora. Sem a média semanal, alguns itens por quilometragem não têm data prevista." : "Nada pendente nos próximos 30 dias." : noLast ? "Os avisos aparecem aqui depois que você informar quando o serviço foi feito pela última vez." : "Os avisos aparecem aqui depois que você configurar o plano de manutenção."}</p>
                  {firstGap && <p className="mt-1">{firstGap.gap.missing === "last" ? `${MISSING_LAST} de “${firstGap.gap.itemName}”` : "Falta configurar o plano"} (<VehicleName name={nameOf(firstGap.vehicle)} />).</p>}
                  {firstGap && canAddVehicle && <LinkButton href={planGapHref(firstGap.vehicle.id, firstGap.gap)} variant="secondary" className="mt-4">{firstGap.gap.missing === "last" ? "Informar a última realização" : "Configurar o plano"}</LinkButton>}
                </div>
              ) : (
                <ul className="-mx-2">
                  {attention.map((s) => (
                    <li key={`${s.vehicle.id}-${s.catalog_id}`}>
                      <Link href={`/app/veiculos/${s.vehicle.id}?aba=manutencoes`} className="flex items-center gap-3 rounded-[14px] px-2 py-2.5 transition-colors hover:bg-slate-50">
                        <StatusLight status={s.status} system={s.maintenance_catalog.system} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-semibold">{s.maintenance_catalog.name}</div>
                          <div className="truncate text-sm text-slate-500">{isUndated(s) ? <><span className="num">{relativeKm(s.remaining_km as number)}</span> · <VehicleName name={nameOf(s.vehicle)} /></> : <><VehicleName name={nameOf(s.vehicle)} /> · <span className="num">{formatDate(s.estimated_due_date)} ({relativeDays(s.remaining_days)})</span></>}</div>
                        </div>
                        <StatusBadge status={s.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="space-y-5">
              <Card className="p-5">
                <div className="mb-2 flex items-center justify-between gap-3"><h2 className="text-lg font-extrabold">Prazos e documentos</h2><CalendarClock className="size-5 text-slate-400" aria-hidden /></div>
                {deadlines.length === 0 ? (
                  <p className="text-sm text-slate-500">Cadastre licenciamento, IPVA e seguro na aba <b>Prazos</b> de cada veículo para receber avisos.</p>
                ) : (
                  <ul className="-mx-2">
                    {deadlines.slice(0, 4).map((d) => {
                      const { status, days } = deadlineStatus(d.due_on, todayStr);
                      return (
                        <li key={d.id}>
                          <Link href={`/app/veiculos/${d.vehicle_id}?aba=prazos`} className="flex min-h-11 items-center gap-3 rounded-[12px] px-2 py-2 hover:bg-slate-50">
                            <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${STATUS_STYLE[status].dot}`} />
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{d.title}</span><span className="block truncate text-xs text-slate-500"><VehicleName name={d.vehicleName} /></span></span>
                            <span className={`num shrink-0 text-xs font-semibold ${STATUS_STYLE[status].text}`} title={formatDate(d.due_on)}>{relativeDays(days)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
              <Card className="grid grid-cols-3 divide-x divide-slate-200 py-4">
                {lights.map((l) => (
                  <div key={l.label} className="px-3 text-center">
                    <div className="num text-[26px] leading-none font-semibold">{l.n}</div>
                    <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500"><span className={`size-2 rounded-full ${l.cls}`} aria-hidden />{l.label}</div>
                  </div>
                ))}
              </Card>
            </div>
          </div>

          <div>
            <h2 className="mt-5 mb-4 text-lg font-extrabold">{driver?.shared ? "Veículos da conta" : driver ? "Veículos com você" : "Seus veículos"}</h2>
            <div className="stagger grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{vehicles.map((v) => <VehicleCard key={v.id} v={v} canLog={canAddVehicle || driver !== null} canEdit={canAddVehicle} />)}</div>
            {driver && driver.others > 0 && <LinkButton href="/app/garagem" variant="secondary" className="mt-5">Ver todos os veículos da conta</LinkButton>}
          </div>
        </div>
      )}
    </>
  );
}
