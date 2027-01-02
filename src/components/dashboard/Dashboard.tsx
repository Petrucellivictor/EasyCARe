/** Tela inicial do proprietário e do motorista. Recebe os dados já carregados (a página busca no Supabase). */
import Link from "next/link";
import { ChevronRight, KeyRound } from "lucide-react";
import type { VehicleWithStatus } from "@/lib/queries";
import { Card, EmptyState, LinkButton, Notice } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/maintenance/status";
import { StatusLight } from "@/components/maintenance/StatusLight";
import { STATUS_SEVERITY } from "@/lib/maintenance/engine";
import { VehicleRows } from "@/components/vehicle/VehicleRows";
import { Welcome } from "./Welcome";
import { FirstSteps } from "./FirstSteps";
import { RoadScene, type SceneVehicle } from "./RoadScene";
import { MISSING_LAST, planGap, planGapHref, type FirstStepsState } from "./first-steps";
import { STATUS_STYLE } from "@/lib/labels";
import { deadlineStatus } from "@/lib/deadlines";
import { formatBRL, formatDate, plural, relativeDays, todayIso, vehicleLabel } from "@/lib/format";
import { usageCopy } from "@/lib/usage";
import { compareDue, dueBy, isUndated, weeklyKmHref } from "@/lib/maintenance/due";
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
  const attention = all.filter((s) => ["overdue", "urgent", "soon"].includes(s.status)).sort(compareDue);
  const undated = all.some((s) => isUndated(s) && s.status !== "not_configured");
  const attnCount = attention.length;
  const late = count(["overdue"]);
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
  const canLog = canAddVehicle || driver !== null;
  // Quem tem algo mais perto de vencer abre a estrada. Os demais ficam a um toque.
  const scene: SceneVehicle[] = [...vehicles]
    .map((v) => ({ v, due: v.schedules.filter((s) => s.is_enabled && ["ok", "scheduled", "soon", "urgent", "overdue"].includes(s.status)).sort(compareDue) }))
    .sort((a, b) => (a.due[0] && b.due[0] ? compareDue(a.due[0], b.due[0]) : Number(!a.due[0]) - Number(!b.due[0])) || STATUS_SEVERITY[b.v.worst] - STATUS_SEVERITY[a.v.worst])
    .slice(0, 12)
    .map(({ v, due }) => {
      const gap = planGap(v.schedules);
      const first = due[0];
      const blind = Boolean(first && isUndated(first));
      return {
        id: v.id, title: vehicleLabel(v), name: `${v.make_name} ${v.model_name}`, plate: v.plate, hull: v.hull_registration, type: v.vehicle_type, km: v.current_km, photoUrl: v.photoUrl ?? null,
        lead: first ? "Próxima manutenção" : driver?.shared ? "Veículo da conta" : "Seu veículo",
        signs: due.slice(0, 4).map((s) => ({ id: s.catalog_id, name: s.maintenance_catalog.name, due: dueBy(s, v.vehicle_type), status: s.status, href: `/app/veiculos/${v.id}?aba=manutencoes&item=${s.catalog_id}#item-${s.catalog_id}` })),
        note: !first ? gap?.missing === "last" ? `${MISSING_LAST} de “${gap.itemName}” para ver a próxima parada.` : "Configure o plano de manutenção para ver a próxima parada."
          : blind ? `Por ${usageCopy(v.vehicle_type).noun.toLowerCase()}. Sem a média semanal do veículo, não há data prevista.`
          : `${first.maintenance_catalog.name}: ${first.status === "overdue" ? "previsão era" : "previsão para"} ${formatDate(first.estimated_due_date)}, por ${first.due_by === "km" ? usageCopy(v.vehicle_type).noun.toLowerCase() : "tempo"}, o que vier primeiro.`,
        weeklyHref: blind && canAddVehicle ? weeklyKmHref(v.id) : null,
      };
    });
  const today = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date(`${todayIso()}T12:00:00`));
  const stepsVehicle = vehicles.find((v) => v.id === steps?.vehicleId);
  const stepsCard = steps && <FirstSteps state={steps} vehicleName={stepsVehicle && vehicleLabel(stepsVehicle)} />;

  return (
    <>
      {senha && <div className="mb-4"><Notice tone="success">Senha atualizada com sucesso.</Notice></div>}
      <header className="mb-6 animate-fade-up">
        <p className="text-[15px] text-slate-600 first-letter:uppercase">{today}</p>
        <h1 className="text-[32px] leading-[1.05] font-bold sm:text-[40px]">{firstName ? `Olá, ${firstName}` : "Sua garagem"}</h1>
        {vehicles.length > 0 && (
          <p className="mt-2 text-lg text-slate-700">
            {attnCount ? <><b className="num font-bold text-ink">{attnCount}</b> {plural(attnCount, "manutenção pede", "manutenções pedem")} atenção{late > 0 && <>, <b className="font-semibold text-status-overdue-ink"><span className="num">{late}</span> {plural(late, "vencida", "vencidas")}</b></>}.</> : noPlan ? noPlanText : "Nada pede atenção agora."}
          </p>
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
          <RoadScene vehicles={scene} canLog={canLog} />

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-5 pb-3 sm:px-6">
                <h2 className="text-[22px] font-bold">Precisa de você</h2>
                <Link href={!attnCount && noLast ? "/app/manutencoes?filtro=configurar" : "/app/manutencoes"} className="link inline-flex min-h-11 items-center text-[15px]">Todas as manutenções</Link>
              </div>
              {attention.length === 0 ? (
                <div className="border-t border-slate-200 px-5 py-6 text-[15px] text-slate-600 sm:px-6">
                  <p>{noPlan < vehicles.length ? undated ? "Nada pendente agora. Sem a média semanal, alguns itens por km ou horas não têm data prevista." : "Nada pendente nos próximos 30 dias." : noLast ? "Os avisos aparecem aqui depois que você informar quando o serviço foi feito pela última vez." : "Os avisos aparecem aqui depois que você configurar o plano de manutenção."}</p>
                  {firstGap && <p className="mt-1">{firstGap.gap.missing === "last" ? `${MISSING_LAST} de “${firstGap.gap.itemName}”` : "Falta configurar o plano"} (<VehicleName name={nameOf(firstGap.vehicle)} />).</p>}
                  {firstGap && canAddVehicle && <LinkButton href={planGapHref(firstGap.vehicle.id, firstGap.gap)} variant="secondary" className="mt-4">{firstGap.gap.missing === "last" ? "Informar a última realização" : "Configurar o plano"}</LinkButton>}
                </div>
              ) : (
                <ul className="divide-y divide-slate-200 border-t border-slate-200">
                  {attention.slice(0, 8).map((s) => (
                    <li key={`${s.vehicle.id}-${s.catalog_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 pr-3 pl-3 transition-colors hover:bg-slate-50 sm:pr-4 sm:pl-4">
                      <Link href={`/app/veiculos/${s.vehicle.id}?aba=manutencoes&item=${s.catalog_id}#item-${s.catalog_id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2">
                        <StatusLight status={s.status} system={s.maintenance_catalog.system} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-base font-semibold">{s.maintenance_catalog.name}</span>
                          <span className="block text-[15px] text-slate-600"><span className={`num font-semibold ${STATUS_STYLE[s.status].text}`}>{dueBy(s, s.vehicle.vehicle_type)}</span> · <VehicleName name={nameOf(s.vehicle)} /></span>
                        </span>
                        <span className="max-sm:hidden"><StatusBadge status={s.status} /></span>
                      </Link>
                      {canLog && <Link href={`/app/veiculos/${s.vehicle.id}/registrar?item=${s.catalog_id}`} aria-label={`Registrar ${s.maintenance_catalog.name} do ${nameOf(s.vehicle)}`} className="inline-flex min-h-11 shrink-0 items-center rounded-[10px] px-3 text-[15px] font-semibold text-brand-700 hover:bg-brand-50">Registrar</Link>}
                    </li>
                  ))}
                  {attention.length > 8 && <li className="px-5 py-3 text-[15px] text-slate-600 sm:px-6">E mais <span className="num">{attention.length - 8}</span> na lista completa.</li>}
                </ul>
              )}
            </Card>

            <Card className="divide-y divide-slate-200">
              <div className="p-5">
                <h2 className="text-[19px] font-bold">Prazos e documentos</h2>
                {deadlines.length === 0 ? (
                  <p className="mt-1 text-[15px] text-slate-600">Cadastre licenciamento, IPVA e seguro na aba Prazos de cada veículo para receber avisos.</p>
                ) : (
                  <ul className="-mx-2 mt-1">
                    {deadlines.slice(0, 4).map((d) => {
                      const { status, days } = deadlineStatus(d.due_on, todayStr);
                      return (
                        <li key={d.id}>
                          <Link href={`/app/veiculos/${d.vehicle_id}?aba=prazos`} className="flex min-h-12 items-center gap-3 rounded-[10px] px-2 py-1.5 hover:bg-slate-50">
                            <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${STATUS_STYLE[status].dot}`} />
                            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{d.title}</span><span className="block truncate text-sm text-slate-600"><VehicleName name={d.vehicleName} /></span></span>
                            <span className={`num shrink-0 text-[15px] font-semibold ${STATUS_STYLE[status].text}`} title={formatDate(d.due_on)}>{relativeDays(days)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <Link href="/app/relatorios" className="flex min-h-20 items-center gap-3 px-5 py-4 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2">
                <span className="min-w-0 flex-1"><span className="block text-[15px] text-slate-600">Gastos do mês, com combustível</span><span className="num block text-[26px] leading-tight font-bold">{formatBRL(monthSpend)}</span></span>
                <ChevronRight className="size-4 shrink-0 text-slate-500" aria-hidden />
              </Link>
              <Link href="/app/agendamentos" className="flex min-h-16 items-center gap-3 rounded-b-xl px-5 py-4 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2">
                <span className="min-w-0 flex-1"><span className="block text-[15px] text-slate-600">Orçamentos e OS</span><span className={`block font-semibold ${awaiting ? "text-accent-700" : ""}`}>{awaiting ? <><span className="num">{awaiting}</span> aguardando você</> : "Nada aguardando"}</span></span>
                <ChevronRight className="size-4 shrink-0 text-slate-500" aria-hidden />
              </Link>
            </Card>
          </div>

          {(vehicles.length > 1 || (driver?.others ?? 0) > 0) && (
            <div>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 className="text-[22px] font-bold">{driver?.shared ? "Veículos da conta" : driver ? "Veículos com você" : "Seus veículos"}</h2>
                {vehicles.length > 6 && <Link href="/app/garagem" className="link inline-flex min-h-11 items-center text-[15px]">Ver todos na garagem</Link>}
              </div>
              <VehicleRows vehicles={vehicles.slice(0, 6)} />
              {driver && driver.others > 0 && <LinkButton href="/app/garagem" variant="secondary" className="mt-5">Ver todos os veículos da conta</LinkButton>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
