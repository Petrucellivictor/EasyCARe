import Link from "next/link";
import { Ban, Wrench } from "lucide-react";
import { availability, rowStatus, type FleetRow } from "@/lib/fleet/dashboard";
import { formatBRL, formatDate, formatKm, relativeDays } from "@/lib/format";
import { StatusBadge } from "@/components/maintenance/status";
import { Plate } from "@/components/vehicle/Plate";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";

const perKm = (c: number | null) => (c == null ? null : `${formatBRL(Math.round(c))}/km`);
const next = (r: FleetRow) => (r.next_name ? `${r.next_name}${r.next_days != null ? `, ${relativeDays(r.next_days)}` : ""}` : r.needs_baseline ? "Falta informar a última realização" : "Plano não configurado");

export function AvailabilityTag({ r }: { r: FleetRow }) {
  const a = availability(r);
  if (a === "available") return null;
  return a === "workshop"
    ? <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-brand-700"><Wrench className="size-3.5" aria-hidden /> Na oficina</span>
    : <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-status-overdue-ink" title={r.check_at ? `Checklist de ${formatDate(r.check_at)}` : undefined}><Ban className="size-3.5" aria-hidden /> Parado pelo checklist</span>;
}

export function FleetTable({ rows }: { rows: FleetRow[] }) {
  return (
    <>
      <div className="card hidden overflow-hidden lg:block">
        <table className="w-full table-fixed text-sm">
          <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="w-[29%] px-5 py-3 font-medium">Veículo</th><th className="w-[27%] px-3 py-3 font-medium">Situação</th><th className="w-[15%] px-3 py-3 font-medium">Motorista</th>
            <th className="px-3 py-3 text-right font-medium">Quilometragem</th><th className="px-5 py-3 text-right font-medium">Custo em 1 ano</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={r.id} className="relative transition-colors hover:bg-slate-50">
                <td className="px-5 py-3.5"><div className="flex items-center gap-3"><Plate plate={r.plate} size="sm" /><div className="min-w-0">
                  <Link href={`/app/veiculos/${r.id}`} className="block truncate font-semibold after:absolute after:inset-0">{r.make_name} {r.model_name}</Link>
                  <span className="text-xs text-slate-500">{VEHICLE_TYPE_LABEL[r.vehicle_type]}{r.model_year ? ` · ${r.model_year}` : ""}</span></div></div></td>
                <td className="px-3 py-3.5"><div className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><StatusBadge status={rowStatus(r)} /><AvailabilityTag r={r} /></div><div className="mt-1 truncate text-xs text-slate-500">{next(r)}</div></td>
                <td className="px-3 py-3.5">{r.driver_name ? <span className="block truncate">{r.driver_name}</span> : <span className="text-slate-500">Sem motorista</span>}</td>
                <td className="px-3 py-3.5 text-right"><div className="num">{formatKm(r.current_km)}</div><div className="text-xs text-slate-500">em {formatDate(r.km_updated_at)}</div></td>
                <td className="px-5 py-3.5 text-right"><div className="num font-semibold">{formatBRL(r.maintenance_cents + r.fuel_cents)}</div><div className="text-xs whitespace-nowrap text-slate-500">{perKm(r.cost_per_km_cents) ? <span className="num">{perKm(r.cost_per_km_cents)}</span> : "sem custo por km"}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 lg:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/app/veiculos/${r.id}`} className="card card-hover block p-4">
              <span className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><VehicleTypeIcon type={r.vehicle_type} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-bold">{r.make_name} {r.model_name}</span><span className="block truncate text-sm text-slate-500">{r.driver_name ?? "Sem motorista"}</span></span>
                <Plate plate={r.plate} size="sm" />
              </span>
              <span className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1"><StatusBadge status={rowStatus(r)} /><AvailabilityTag r={r} /></span>
              <span className="mt-1.5 block truncate text-xs text-slate-500">{next(r)}</span>
              <span className="num mt-3 flex justify-between gap-3 border-t border-slate-200 pt-3 text-sm"><span>{formatKm(r.current_km)}</span><span className="text-right">{formatBRL(r.maintenance_cents + r.fuel_cents)}{perKm(r.cost_per_km_cents) && <span className="text-slate-500"> · {perKm(r.cost_per_km_cents)}</span>}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
