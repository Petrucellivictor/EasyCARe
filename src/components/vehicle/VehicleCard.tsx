import Link from "next/link";
import { ViewTransition } from "react";
import type { VehicleWithStatus } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import { formatUsage } from "@/lib/usage";
import { STATUS_STYLE, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { HealthGauge } from "@/components/maintenance/status";
import { StatusLight } from "@/components/maintenance/StatusLight";
import { MISSING_LAST, planGap, planGapHref } from "@/components/dashboard/first-steps";
import { dueIn, isUndated, weeklyKmHref } from "@/lib/maintenance/due";
import { ChevronRight } from "lucide-react";
import { Plate } from "./Plate";
import { TwinShot } from "@/components/twin/TwinShot";
import { twinItems } from "@/components/twin/from";

const FOOT = "flex min-h-14 items-center gap-3 border-t border-slate-200 px-4 py-2.5 text-[15px] transition-colors";

/** `canLog`: a pessoa registra serviços neste veículo. `canEdit`: altera o cadastro. Sem isso, o cartão só diz o que falta. */
export function VehicleCard({ v, canLog = false, canEdit = false }: { v: VehicleWithStatus; canLog?: boolean; canEdit?: boolean }) {
  const enabled = v.schedules.filter((s) => s.is_enabled && s.status !== "not_configured");
  const gap = planGap(v.schedules);
  const href = `/app/veiculos/${v.id}`;
  const body = (
    <>
      <ViewTransition name={`vehicle-${v.id}`} share="morph" default="none">
        <div className="studio relative h-52 overflow-hidden">
          {v.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
            <img src={v.photoUrl} alt="" className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" />
          ) : (
            <TwinShot type={v.vehicle_type} electric={v.fuel === "electric"} items={twinItems(v.schedules)} className="absolute inset-0 size-full transition-transform duration-700 ease-out-soft group-hover:scale-[1.06]" />
          )}
          <div className="absolute top-3 left-3 rounded-md bg-panel/90 px-2 py-0.5 text-[13px] font-semibold text-ink">{VEHICLE_TYPE_LABEL[v.vehicle_type]}</div>
          {v.is_demo && <div className="absolute top-3 right-3 rounded-md bg-accent-500 px-2 py-0.5 text-[13px] font-semibold text-brand-950">DEMO</div>}
          <div className={`absolute inset-x-0 bottom-0 h-1 ${STATUS_STYLE[v.worst].dot}`} aria-hidden />
        </div>
      </ViewTransition>
      <div className="flex items-center gap-4 p-4">
        <HealthGauge score={v.health} statuses={enabled.map((s) => s.status)} size={68} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[22px] leading-tight font-bold">{v.make_name} {v.model_name}</h3>
          <p className="truncate text-[15px] text-slate-600">{[v.version_name, v.model_year].filter(Boolean).join(" · ") || VEHICLE_TYPE_LABEL[v.vehicle_type]}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2.5"><Plate plate={v.plate} hull={v.hull_registration} type={v.vehicle_type} size="sm" /><span className="num text-base font-semibold">{formatUsage(v.current_km, v.vehicle_type)}</span></div>
        </div>
      </div>
    </>
  );
  if (gap?.missing === "last" && canLog) {
    // Dois destinos no mesmo cartão: o veículo e o registro do que falta. Link dentro de link não é válido.
    return (
      <div className="card card-hover group overflow-hidden">
        <Link href={href} className="block rounded-t-[inherit] focus-visible:-outline-offset-2">{body}</Link>
        <Link href={planGapHref(v.id, gap)} className={`${FOOT} min-h-11 font-medium text-brand-700 hover:bg-slate-100`}>
          <span className="min-w-0 flex-1 px-1">{MISSING_LAST}<span className="block text-[13px] font-normal text-slate-500">{gap.itemName}</span></span>
          <ChevronRight className="size-4 shrink-0" aria-hidden />
        </Link>
      </div>
    );
  }
  if (v.next && isUndated(v.next)) {
    const line = (
      <>
        <StatusLight status={v.next.status} system={v.next.maintenance_catalog.system} size="sm" />
        <span className="min-w-0 flex-1 font-medium text-ink">{v.next.maintenance_catalog.name} <span className={`num font-semibold whitespace-nowrap ${STATUS_STYLE[v.next.status].text}`}>{dueIn(v.next, v.vehicle_type)}</span>
          <span className={`block text-[13px] font-normal ${canEdit ? "text-brand-700" : "text-slate-500"}`}>{canEdit ? "Informe a média semanal para estimar a data" : "Sem média semanal, não há data prevista"}</span></span>
      </>
    );
    return (
      <div className="card card-hover group overflow-hidden">
        <Link href={href} className="block rounded-t-[inherit] focus-visible:-outline-offset-2">{body}</Link>
        {canEdit ? <Link href={weeklyKmHref(v.id)} className={`${FOOT} min-h-11 hover:bg-slate-100`}>{line}<ChevronRight className="size-4 shrink-0 text-brand-700" aria-hidden /></Link> : <div className={FOOT}>{line}</div>}
      </div>
    );
  }
  return (
    <Link href={href} className="card card-hover group block overflow-hidden">
      {body}
      <div className={FOOT}>
        {v.next ? (
          <>
            <StatusLight status={v.next.status} system={v.next.maintenance_catalog.system} size="sm" />
            <span className="min-w-0 flex-1 truncate font-medium">{v.next.maintenance_catalog.name}</span>
            <span className={`num shrink-0 font-semibold ${STATUS_STYLE[v.next.status].text}`} title={formatDate(v.next.estimated_due_date)}>{dueIn(v.next, v.vehicle_type)}</span>
          </>
        ) : (
          <span className="px-1 text-slate-500">{gap?.missing === "last" ? `${MISSING_LAST}.` : "Configure o plano para ver previsões."}</span>
        )}
      </div>
    </Link>
  );
}
