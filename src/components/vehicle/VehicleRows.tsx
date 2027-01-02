import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { VehicleWithStatus } from "@/lib/queries";
import { formatUsage } from "@/lib/usage";
import { dueBy } from "@/lib/maintenance/due";
import { MISSING_LAST, planGap } from "@/components/dashboard/first-steps";
import { StatusBadge } from "@/components/maintenance/status";
import { Plate } from "./Plate";
import { TwinShot } from "@/components/twin/TwinShot";
import { twinItems } from "@/components/twin/from";

/** Veículos em linhas de um painel só: para comparar vários de relance. */
export function VehicleRows({ vehicles }: { vehicles: VehicleWithStatus[] }) {
  return (
    <ul className="card divide-y divide-slate-200 overflow-hidden">
      {vehicles.map((v) => {
        const gap = planGap(v.schedules);
        return (
          <li key={v.id}>
            <Link href={`/app/veiculos/${v.id}`} className="grid min-h-20 grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-5 md:grid-cols-[88px_minmax(0,1.3fr)_minmax(0,1fr)_120px_20px]">
              {v.photoUrl
                // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
                ? <img src={v.photoUrl} alt="" className="h-14 w-full rounded-lg object-cover" />
                : <TwinShot type={v.vehicle_type} electric={v.fuel === "electric"} items={twinItems(v.schedules)} className="h-14 w-full" />}
              <span className="min-w-0">
                <span className="block truncate font-display text-lg leading-tight font-semibold">{v.make_name} {v.model_name}{v.model_year ? ` ${v.model_year}` : ""}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-slate-600"><Plate plate={v.plate} hull={v.hull_registration} type={v.vehicle_type} size="sm" /><span className="num">{formatUsage(v.current_km, v.vehicle_type)}</span></span>
              </span>
              <span className="col-span-2 col-start-2 row-start-2 min-w-0 text-[15px] md:col-span-1 md:col-start-auto md:row-start-auto">
                {v.next
                  ? <><span className="text-slate-700">{v.next.maintenance_catalog.name}</span> <span className="num font-semibold whitespace-nowrap">{dueBy(v.next, v.vehicle_type)}</span></>
                  : <span className="text-slate-600">{gap?.missing === "last" ? MISSING_LAST : "Sem previsão ainda"}</span>}
              </span>
              <span className="max-md:row-start-1 max-md:col-start-3"><StatusBadge status={v.worst} /></span>
              <ChevronRight className="size-4 text-slate-500 max-md:hidden" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
