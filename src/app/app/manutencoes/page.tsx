import type { Metadata } from "next";
import Link from "next/link";
import { Wrench } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { listVehiclesWithStatus } from "@/lib/queries";
import { Card, EmptyState, LinkButton, PageHeader, buttonClass } from "@/components/ui/primitives";
import { StatusBadge, StatusLegend } from "@/components/maintenance/status";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { compareDue, dueIn, isUndated, weeklyKmHref } from "@/lib/maintenance/due";
import { formatDate, formatKm, relativeDays, relativeKm } from "@/lib/format";
import { vehicleNames } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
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
const VEHICLE_LINK = "inline-flex min-h-11 min-w-11 items-center justify-center px-1.5";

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
  const edits = canManage(ctx.role);
  // Nada pendente não é "nada configurado": quem já tem previsão vai para a lista completa.
  const configured = vehicles.filter((v) => !sp.veiculo || v.id === sp.veiculo).flatMap((v) => v.schedules).filter((s) => s.is_enabled && FILTERS[1].statuses.includes(s.status));
  const qs = (f: string, veh?: string) => `/app/manutencoes?filtro=${f}${veh ? `&veiculo=${veh}` : ""}`;
  return (
    <>
      <PageHeader title="Manutenções" description="Planejamento preventivo de todos os veículos, pelo primeiro limite atingido: quilometragem ou tempo." />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link key={f.id} href={qs(f.id, sp.veiculo)} aria-current={f.id === filter.id ? "true" : undefined} className={`inline-flex min-h-11 items-center rounded-full px-3.5 text-sm ring-1 ring-inset ${f.id === filter.id ? "bg-brand-600 text-white ring-brand-600" : "bg-panel ring-slate-200 hover:ring-slate-300"}`}>{f.label}</Link>
        ))}
        {vehicles.length > MAX_LINKS && (
          <form key={sp.veiculo ?? ""} className="flex w-full gap-2 sm:ml-auto sm:w-auto">
            <input type="hidden" name="filtro" value={filter.id} />
            <Select name="veiculo" defaultValue={sp.veiculo ?? ""} aria-label="Veículo" className="min-w-0 flex-1 sm:w-72"><option value="">Todos os veículos</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{names.get(v.id)}</option>)}</Select>
            <button className={buttonClass("secondary", "min-h-12 shrink-0")}>Ver</button>
          </form>
        )}
        {vehicles.length > 1 && vehicles.length <= MAX_LINKS && (
          <div className="ml-auto flex flex-wrap gap-x-1 text-sm">
            <Link href={qs(filter.id)} aria-current={!sp.veiculo ? "true" : undefined} className={`${VEHICLE_LINK} ${!sp.veiculo ? "font-medium text-brand-700" : "text-slate-600 hover:text-ink"}`}>Todos</Link>
            {vehicles.map((v) => <Link key={v.id} href={qs(filter.id, v.id)} aria-current={sp.veiculo === v.id ? "true" : undefined} className={`${VEHICLE_LINK} ${sp.veiculo === v.id ? "font-medium text-brand-700" : "text-slate-600 hover:text-ink"}`}><VehicleName name={names.get(v.id) ?? ""} /></Link>)}
          </div>
        )}
      </div>
      <div className="mb-4"><StatusLegend /></div>
      {rows.length === 0 ? (
        <EmptyState icon={<Wrench className="size-6" />} title={filter.id === "pendentes" ? "Nenhuma manutenção pendente" : "Nada por aqui"}
          description={filter.id === "configurar" ? "Todos os itens com intervalo já têm a última realização registrada." : configured.length ? `${configured.length === 1 ? "O item configurado está" : `Os ${configured.length} itens configurados estão`} em dia.` : "Configure intervalos no plano de manutenção de cada veículo para ver as previsões."}
          action={filter.id === "pendentes" && configured.length ? <LinkButton href={qs("todas", sp.veiculo)} variant="secondary">Ver todas</LinkButton> : undefined} />
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="hidden bg-slate-50 text-left text-xs text-slate-500 md:table-header-group">
              <tr><th className="px-5 py-3 font-medium">Manutenção</th><th className="px-3 py-3 font-medium">Veículo</th><th className="px-3 py-3 font-medium">Previsão</th><th className="px-3 py-3 font-medium">Km restante</th><th className="px-5 py-3 text-right font-medium">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => (
                <tr key={`${r.vehicle.id}-${r.catalog_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 md:table-row md:p-0">
                  <td className="w-full md:w-auto md:px-5 md:py-3"><Link href={`/app/veiculos/${r.vehicle.id}?aba=manutencoes`} className="flex min-h-11 items-center gap-2 font-medium hover:underline"><span className={`size-2 rounded-full ${STATUS_STYLE[r.status].dot}`} aria-hidden /><span>{r.maintenance_catalog.name}{isUndated(r) && <span className="num"> {dueIn(r)}</span>}</span></Link></td>
                  <td className="text-slate-600 md:px-3 md:py-3"><VehicleName name={names.get(r.vehicle.id) ?? ""} /></td>
                  {isUndated(r) ? (
                    <td className="text-slate-600 md:px-3">{edits ? <Link href={weeklyKmHref(r.vehicle.id)} className="inline-flex min-h-11 items-center font-medium text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Informar a média semanal</Link> : "Sem data prevista"}</td>
                  ) : <td className="num text-slate-600 md:px-3 md:py-3">{r.estimated_due_date ? `${formatDate(r.estimated_due_date)} · ${relativeDays(r.remaining_days)}` : "—"}{r.due_by ? <span className="ml-1 text-xs text-slate-500">({r.due_by === "km" ? "km" : "tempo"})</span> : null}</td>}
                  <td className={`num text-slate-600 md:px-3 md:py-3 ${isUndated(r) ? "max-md:hidden" : ""}`}>{r.remaining_km == null ? "—" : r.remaining_km < 0 ? relativeKm(r.remaining_km) : formatKm(r.remaining_km)}</td>
                  <td className="ml-auto md:px-5 md:py-3 md:text-right"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
