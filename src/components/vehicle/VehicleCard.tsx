import Link from "next/link";
import { Gauge, CalendarClock } from "lucide-react";
import type { VehicleWithStatus } from "@/lib/queries";
import { formatDate, formatKm, formatPlate, relativeDays } from "@/lib/format";
import { STATUS_STYLE, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { StatusBadge } from "@/components/maintenance/status";
import { VehicleTypeIcon } from "./VehicleTypeIcon";

export function VehicleCard({ v }: { v: VehicleWithStatus }) {
  const s = STATUS_STYLE[v.worst];
  return (
    <Link href={`/app/veiculos/${v.id}`} className="card group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:-translate-y-0.5">
      <div className="relative h-36 overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700">
        {v.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária
          <img src={v.photoUrl} alt="" className="size-full object-cover opacity-90 transition group-hover:scale-[1.02]" />
        ) : (
          <div className="grid size-full place-items-center text-white/25"><VehicleTypeIcon type={v.vehicle_type} className="size-16" /></div>
        )}
        <div className={`absolute inset-x-0 bottom-0 h-1 ${s.dot}`} aria-hidden />
        <div className="absolute top-3 left-3 rounded-lg bg-black/40 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">{VEHICLE_TYPE_LABEL[v.vehicle_type]}</div>
        {v.is_demo && <div className="absolute top-3 right-3 rounded-lg bg-accent-600 px-2 py-1 text-[11px] font-semibold text-white">DEMO</div>}
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-semibold">{v.make_name} {v.model_name}</h3>
            <p className="truncate text-xs text-slate-500">{[v.version_name, v.model_year].filter(Boolean).join(" · ") || "—"}</p>
          </div>
          <StatusBadge status={v.worst} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div className="flex items-center gap-2 text-slate-600"><Gauge className="size-4" aria-hidden /><span className="num">{formatKm(v.current_km)}</span></div>
          <div className="num text-right text-slate-600">{formatPlate(v.plate)}</div>
        </div>
        <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-xs">
          {v.next ? (
            <div className="flex items-center gap-2">
              <CalendarClock className={`size-4 shrink-0 ${STATUS_STYLE[v.next.status].text}`} aria-hidden />
              <span className="min-w-0 flex-1 truncate"><span className="font-medium">{v.next.maintenance_catalog.name}</span></span>
              <span className="num shrink-0 text-slate-600" title={formatDate(v.next.estimated_due_date)}>{relativeDays(v.next.remaining_days)}</span>
            </div>
          ) : (
            <span className="text-slate-500">Configure o plano de manutenção para ver previsões.</span>
          )}
        </div>
      </div>
    </Link>
  );
}
