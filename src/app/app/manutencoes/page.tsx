import type { Metadata } from "next";
import Link from "next/link";
import { Wrench } from "lucide-react";
import { canLog, canManage, getContext } from "@/lib/auth";
import { blockedVehicles } from "@/lib/fleet/drivers";
import { listVehiclesWithStatus } from "@/lib/queries";
import { Card, EmptyState, LinkButton, PageHeader, buttonClass } from "@/components/ui/primitives";
import { StatusBadge, StatusLegend } from "@/components/maintenance/status";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { compareDue, dueIn, isUndated, weeklyKmHref } from "@/lib/maintenance/due";
import { formatDate, relativeDays } from "@/lib/format";
import { relativeUsage, usageCopy } from "@/lib/usage";
import { vehicleNames } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
import { Tabs } from "@/components/ui/Tabs";
import { StatusLight } from "@/components/maintenance/StatusLight";
import { Select } from "@/components/ui/form";
import { STATUS_STYLE } from "@/lib/labels";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Manutenções" };

const FILTERS: { id: string; label: string; statuses: MaintenanceStatus[] }[] = [
  { id: "pendentes", label: "Pendentes", statuses: ["overdue", "urgent", "soon"] },
  { id: "todas", label: "Todas configuradas", statuses: ["overdue", "urgent", "soon", "scheduled", "ok"] },
  { id: "configurar", label: "A configurar", statuses: ["needs_baseline"] },
];

/** Acima disso, a fileira de links vira uma lista de escolha. */
const MAX_LINKS = 6;
const VEHICLE_LINK = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] px-3 transition-colors";

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ filtro?: string; veiculo?: string }> }) {
  const sp = single(await searchParams);
  const filter = FILTERS.find((f) => f.id === sp.filtro) ?? FILTERS[0];
  const ctx = await getContext();
  const vehicles = await listVehiclesWithStatus(ctx.supabase, ctx.org.id);
  const names = vehicleNames(vehicles);
  const rows = vehicles
    .filter((v) => !sp.veiculo || v.id === sp.veiculo)
    .flatMap((v) => v.schedules.filter((s) => s.is_enabled && filter.statuses.includes(s.status)).map((s) => ({ ...s, vehicle: v })))
    .sort(compareDue);
  const inFilter = (statuses: MaintenanceStatus[]) => vehicles.filter((v) => !sp.veiculo || v.id === sp.veiculo).flatMap((v) => v.schedules).filter((s) => s.is_enabled && statuses.includes(s.status));
  const edits = canManage(ctx.role);
  const blocked = ctx.role === "driver" ? await blockedVehicles(ctx.supabase, ctx.org.id) : new Set<string>();
  // Nada pendente não é "nada configurado": quem já tem previsão vai para a lista completa.
  const configured = inFilter(FILTERS[1].statuses);
  const qs = (f: string, veh?: string) => `/app/manutencoes?filtro=${f}${veh ? `&veiculo=${veh}` : ""}`;
  return (
    <>
      <PageHeader title="Manutenções" description="Planejamento preventivo de todos os veículos, pelo primeiro limite atingido: uso (km ou horas de motor) ou tempo." />
      <Tabs label="Filtrar manutenções" active={filter.id} className="mb-4" items={FILTERS.map((f) => ({ key: f.id, label: f.label, href: qs(f.id, sp.veiculo), count: inFilter(f.statuses).length }))} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        {vehicles.length > MAX_LINKS && (
          <form key={sp.veiculo ?? ""} className="flex w-full gap-2 sm:w-auto">
            <input type="hidden" name="filtro" value={filter.id} />
            <Select name="veiculo" defaultValue={sp.veiculo ?? ""} aria-label="Veículo" className="min-w-0 flex-1 sm:w-72"><option value="">Todos os veículos</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{names.get(v.id)}</option>)}</Select>
            <button className={buttonClass("secondary", "min-h-12 shrink-0")}>Ver</button>
          </form>
        )}
        {vehicles.length > 1 && vehicles.length <= MAX_LINKS && (
          <div className="flex flex-wrap gap-2 text-[15px]">
            <Link href={qs(filter.id)} aria-current={!sp.veiculo ? "true" : undefined} className={`${VEHICLE_LINK} ${!sp.veiculo ? "bg-brand-100 font-semibold text-ink" : "text-slate-600 ring-1 ring-slate-200 ring-inset hover:text-ink hover:ring-slate-300"}`}>Todos</Link>
            {vehicles.map((v) => <Link key={v.id} href={qs(filter.id, v.id)} aria-current={sp.veiculo === v.id ? "true" : undefined} className={`${VEHICLE_LINK} ${sp.veiculo === v.id ? "bg-brand-100 font-semibold text-ink" : "text-slate-600 ring-1 ring-slate-200 ring-inset hover:text-ink hover:ring-slate-300"}`}><span><VehicleName name={names.get(v.id) ?? ""} /></span></Link>)}
          </div>
        )}
        <StatusLegend />
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<Wrench className="size-6" />} title={filter.id === "pendentes" ? "Nenhuma manutenção pendente" : "Nada por aqui"}
          description={filter.id === "configurar" ? "Todos os itens com intervalo já têm a última realização registrada." : configured.length ? `${configured.length === 1 ? "O item configurado está" : `Os ${configured.length} itens configurados estão`} em dia.` : "Configure intervalos no plano de manutenção de cada veículo para ver as previsões."}
          action={filter.id === "pendentes" && configured.length ? <LinkButton href={qs("todas", sp.veiculo)} variant="secondary">Ver todas</LinkButton> : undefined} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-200">
            {rows.map((r) => (
              <li key={`${r.vehicle.id}-${r.catalog_id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2 transition-colors hover:bg-slate-50 sm:px-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_110px_96px]">
                <Link href={`/app/veiculos/${r.vehicle.id}?aba=manutencoes&item=${r.catalog_id}#item-${r.catalog_id}`} className="flex min-h-14 min-w-0 items-center gap-3 rounded-lg">
                  <StatusLight status={r.status} system={r.maintenance_catalog.system} />
                  <span className="min-w-0"><span className="block text-base font-semibold">{r.maintenance_catalog.name}{isUndated(r) && <span className={`num ${STATUS_STYLE[r.status].text}`}> {dueIn(r, r.vehicle.vehicle_type)}</span>}</span><span className="block text-[15px] text-slate-600"><VehicleName name={names.get(r.vehicle.id) ?? ""} /></span></span>
                </Link>
                <div className="text-[15px] text-slate-600 max-lg:order-3 max-lg:col-span-2 max-lg:pl-[68px]">
                  {isUndated(r)
                    ? edits ? <Link href={weeklyKmHref(r.vehicle.id)} className="link inline-flex min-h-11 items-center">Informar a média semanal</Link> : "Sem data prevista"
                    : r.estimated_due_date
                      ? <><span className={`num font-semibold ${STATUS_STYLE[r.status].text}`}>{relativeDays(r.remaining_days)}</span>{r.remaining_km != null && <> ou <span className="num font-semibold text-ink">{relativeUsage(r.remaining_km, r.vehicle.vehicle_type)}</span></>}<span className="block text-sm">Previsão <span className="num">{formatDate(r.estimated_due_date)}</span>{r.due_by && `, por ${r.due_by === "km" ? usageCopy(r.vehicle.vehicle_type).noun.toLowerCase() : "tempo"}`}</span></>
                      : "Falta informar quando foi feita pela última vez"}
                </div>
                <div><StatusBadge status={r.status} /></div>
                {canLog(ctx.role) && !blocked.has(r.vehicle.id) && <div className="max-lg:order-4 max-lg:col-span-2 max-lg:pl-[56px] lg:text-right"><Link href={`/app/veiculos/${r.vehicle.id}/registrar?item=${r.catalog_id}`} aria-label={`Registrar ${r.maintenance_catalog.name} do ${names.get(r.vehicle.id)}`} className="inline-flex min-h-11 items-center rounded-[10px] px-3 text-[15px] font-semibold text-brand-700 hover:bg-brand-50">Registrar</Link></div>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
