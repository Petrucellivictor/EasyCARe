"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, ClipboardCheck, Gauge } from "lucide-react";
import { formatPlate } from "@/lib/format";
import { usageCopy } from "@/lib/usage";
import { Plate } from "@/components/vehicle/Plate";
import { QuickButton } from "@/components/app/QuickButton";
import { buttonClass } from "@/components/ui/primitives";
import { TwinScene, type TwinVehicle } from "@/components/twin/TwinScene";

export interface SceneVehicle {
  twin: TwinVehicle; title: string; name: string; plate: string | null; hull: string | null;
  /** O que a pessoa precisa saber sobre a previsão: a data, a falta dela ou a falta do plano. */
  note: string;
  weeklyHref: string | null;
}

/** Início: o veículo escolhido em raio-X. Com mais de um, a troca fica no topo. */
export function HomeScene({ vehicles, canLog, greeting }: { vehicles: SceneVehicle[]; canLog: boolean; greeting: React.ReactNode }) {
  const [id, setId] = useState(vehicles[0].twin.id);
  const v = vehicles.find((x) => x.twin.id === id) ?? vehicles[0], id0 = v.twin.id;
  return (
    <TwinScene key={id0} vehicle={v.twin} tall
      header={<>
        {vehicles.length > 1 && (
          <div role="group" aria-label="Escolher veículo" className="-mx-1 mb-2 flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {vehicles.map((x) => (
              <button key={x.twin.id} type="button" aria-pressed={x.twin.id === id0} onClick={() => setId(x.twin.id)}
                className={`min-h-11 shrink-0 rounded-xl px-3 text-[15px] transition-colors focus-visible:-outline-offset-2 ${x.twin.id === id0 ? "bg-slate-100 font-semibold text-ink" : "text-slate-600 hover:text-ink"}`}>
                {x.name}{(x.hull ?? x.plate) && <span className="num ml-2 opacity-80">{x.hull ?? formatPlate(x.plate)}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">{greeting}<h2 className="text-[28px] leading-[1.02] font-semibold sm:text-[44px]">{v.title}</h2></div>
          <Plate plate={v.plate} hull={v.hull} type={v.twin.type} size="lg" className="mt-1 max-sm:hidden" /><Plate plate={v.plate} hull={v.hull} type={v.twin.type} size="sm" className="mt-1 sm:hidden" />
        </div>
      </>}
      note={<p>{v.note}{v.weeklyHref && <> <Link href={v.weeklyHref} className="link inline-flex min-h-11 items-center">Informar a média semanal</Link></>}</p>}
      actions={<>
        {canLog && <Link href={`/app/veiculos/${id0}/checklist`} className={buttonClass("secondary")}><ClipboardCheck className="size-4" aria-hidden /> Checklist</Link>}
        {canLog && <QuickButton vehicle={{ id: id0, name: v.name, plate: v.plate, km: v.twin.km, type: v.twin.type }} className={buttonClass("secondary")}><Gauge className="size-4" aria-hidden /> {usageCopy(v.twin.type).update}</QuickButton>}
        <Link href={`/app/veiculos/${id0}`} className={buttonClass("primary")}>Abrir veículo <ChevronRight className="size-4" aria-hidden /></Link>
      </>} />
  );
}
