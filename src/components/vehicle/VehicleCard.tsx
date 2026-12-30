import Link from "next/link";
import { ViewTransition } from "react";
import type { VehicleWithStatus } from "@/lib/queries";
import { formatDate, formatKm, relativeDays } from "@/lib/format";
import { STATUS_STYLE, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { HealthGauge } from "@/components/maintenance/status";
import { StatusLight } from "@/components/maintenance/StatusLight";
import { Plate } from "./Plate";
import { Silhouette } from "./Silhouette";

export function VehicleCard({ v }: { v: VehicleWithStatus }) {
  const enabled = v.schedules.filter((s) => s.is_enabled && s.status !== "not_configured");
  return (
    <Link href={`/app/veiculos/${v.id}`} className="card card-hover group block overflow-hidden">
      <ViewTransition name={`vehicle-${v.id}`} share="morph" default="none">
        <div className="studio relative h-36 overflow-hidden">
          {v.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
            <img src={v.photoUrl} alt="" className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" />
          ) : (
            <Silhouette type={v.vehicle_type} className="absolute bottom-1 left-1/2 w-[76%] -translate-x-1/2 transition duration-500 ease-out-soft group-hover:-translate-x-[52%]" />
          )}
          <div className="absolute top-3 left-3 rounded-full bg-panel/90 px-2.5 py-1 text-xs font-bold text-ink shadow-sm backdrop-blur">{VEHICLE_TYPE_LABEL[v.vehicle_type]}</div>
          {v.is_demo && <div className="absolute top-3 right-3 rounded-full bg-accent-500 px-2.5 py-1 text-xs font-bold text-brand-950">DEMO</div>}
          <div className={`absolute inset-x-0 bottom-0 h-1 ${STATUS_STYLE[v.worst].dot}`} aria-hidden />
        </div>
      </ViewTransition>
      <div className="flex items-center gap-4 p-4">
        <HealthGauge score={v.health} statuses={enabled.map((s) => s.status)} size={68} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[17px] font-bold">{v.make_name} {v.model_name}</h3>
          <p className="truncate text-sm text-slate-500">{[v.version_name, v.model_year].filter(Boolean).join(" · ") || VEHICLE_TYPE_LABEL[v.vehicle_type]}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2.5"><Plate plate={v.plate} size="sm" /><span className="num text-sm">{formatKm(v.current_km)}</span></div>
        </div>
      </div>
      <div className="mx-4 mb-4 flex items-center gap-3 rounded-[14px] bg-slate-50 p-2.5 pr-3.5 text-sm">
        {v.next ? (
          <>
            <StatusLight status={v.next.status} system={v.next.maintenance_catalog.system} size="sm" />
            <span className="min-w-0 flex-1 truncate font-medium">{v.next.maintenance_catalog.name}</span>
            <span className={`num shrink-0 text-xs font-semibold ${STATUS_STYLE[v.next.status].text}`} title={formatDate(v.next.estimated_due_date)}>{relativeDays(v.next.remaining_days)}</span>
          </>
        ) : (
          <span className="px-1 text-slate-500">Configure o plano para ver previsões.</span>
        )}
      </div>
    </Link>
  );
}
