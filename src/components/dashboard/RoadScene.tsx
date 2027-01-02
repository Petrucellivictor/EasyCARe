"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, ClipboardCheck, Gauge } from "lucide-react";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import type { VehicleType } from "@/lib/types";
import { formatPlate } from "@/lib/format";
import { Plate } from "@/components/vehicle/Plate";
import { Odometer } from "@/components/vehicle/Odometer";
import { RoadBackdrop, SIGN_CLASS, SignPost, signStyle, SignText } from "@/components/vehicle/Road";
import { RoadVehicle } from "@/components/vehicle/RoadVehicle";
import { usageCopy, usageUnit } from "@/lib/usage";
import { QuickButton } from "@/components/app/QuickButton";

export interface RoadSign { id: string; name: string; due: string; status: MaintenanceStatus; href: string }
export interface SceneVehicle {
  id: string; title: string; name: string; plate: string | null; hull: string | null; type: VehicleType; km: number | null; photoUrl: string | null;
  /** Linha acima do nome: "Próxima manutenção", "Seu veículo" ou "Veículo da conta". */
  lead: string;
  signs: RoadSign[];
  /** O que a pessoa precisa saber sobre a previsão: a data, a falta dela ou a falta do plano. */
  note: string;
  weeklyHref: string | null;
}

function Sign({ s, className = "" }: { s: RoadSign; className?: string }) {
  return (
    <li className={`relative flex flex-col items-center justify-end ${className}`}>
      <Link href={s.href} className={`${SIGN_CLASS} transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-white`} style={signStyle(s.status)}><SignText name={s.name} due={s.due} /></Link>
      <SignPost />
    </li>
  );
}

/**
 * Início em forma de estrada: o veículo escolhido na pista e uma placa para cada manutenção à frente, na ordem em que
 * vence e na cor do estado. O que já venceu fica para trás do veículo. A ordem é real, a distância entre placas não é escala.
 */
export function RoadScene({ vehicles, canLog }: { vehicles: SceneVehicle[]; canLog: boolean }) {
  const [id, setId] = useState(vehicles[0].id);
  const v = vehicles.find((x) => x.id === id) ?? vehicles[0];
  const late = v.signs.filter((s) => s.status === "overdue");
  const ahead = v.signs.filter((s) => s.status !== "overdue").slice(0, late.length ? 2 : 3);
  return (
    <section aria-label="Estrada da manutenção" className="overflow-hidden rounded-2xl road-sky text-white">
      {vehicles.length > 1 && (
        <div role="group" aria-label="Escolher veículo" className="flex gap-1 overflow-x-auto border-b border-white/10 px-3 [scrollbar-width:none] sm:px-5">
          {vehicles.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === v.id} onClick={() => setId(x.id)}
              className={`relative min-h-12 shrink-0 px-3 text-[15px] transition-colors focus-visible:-outline-offset-4 focus-visible:outline-white ${x.id === v.id ? "font-semibold text-white after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:bg-[#2ec4b6]" : "text-white/70 hover:text-white"}`}>
              {x.name}{x.plate && <span className="num ml-2 text-white/70">{formatPlate(x.plate)}</span>}{x.hull && <span className="num ml-2 text-white/70">{x.hull}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 px-5 pt-5 sm:px-7 sm:pt-6">
        <div className="flex min-w-0 items-center gap-4">
          {v.photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
            <img src={v.photoUrl} alt="" className="size-16 shrink-0 rounded-[10px] object-cover ring-2 ring-white/80" />
          )}
          <div className="min-w-0">
            <p className="text-[15px] text-[#b9c8dc]">{v.lead}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><h2 className="text-[26px] leading-tight font-bold sm:text-[30px]">{v.title}</h2><Plate plate={v.plate} hull={v.hull} type={v.type} size="sm" className="text-white/70" /></div>
          </div>
        </div>
        <Odometer key={v.id} km={v.km} unit={usageUnit(v.type)} className="text-[26px] sm:text-[32px]" />
      </div>
      <div key={v.id} className="relative mt-5 h-[232px] overflow-hidden sm:h-[300px]">
        <RoadBackdrop />
        <div className="absolute inset-x-5 bottom-[30px] flex items-end gap-4 sm:inset-x-7 sm:bottom-[38px] sm:gap-6">
          {late[0] && <ul aria-label="Já passou do prazo" className="mb-[46px] w-[132px] shrink-0 sm:mb-[58px] sm:w-44"><Sign s={late[0]} /></ul>}
          <div className={`min-w-0 shrink-0 animate-[drive-in_.9s_var(--ease-out-soft)_both] ${late[0] ? "w-[190px] sm:w-[250px] lg:w-[290px]" : "w-[176px] sm:w-[280px] lg:w-[340px]"}`}><RoadVehicle type={v.type} /></div>
          {ahead.length > 0 && (
            <ul aria-label="Próximas manutenções" className="mb-[46px] flex min-w-0 flex-1 items-end justify-evenly gap-4 sm:mb-[58px] sm:gap-6">
              {ahead.map((s, i) => <Sign key={s.id} s={s} className={`w-full max-w-48 ${i === 0 ? (late[0] ? "max-sm:hidden" : "") : i === 1 ? "max-md:hidden" : "max-xl:hidden"}`} />)}
            </ul>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-x-6 gap-y-3 bg-[#0e1a2b] px-5 py-4 sm:px-7 lg:flex-row lg:items-center lg:justify-between">
        <p className="max-w-xl min-w-0 text-[15px] text-[#c8d3e3]">{v.note}{v.weeklyHref && <> <Link href={v.weeklyHref} className="inline-flex min-h-11 items-center font-semibold text-white underline decoration-[#2ec4b6] decoration-2 underline-offset-4">Informar a média semanal</Link></>}</p>
        <div className="flex flex-wrap gap-2 lg:shrink-0 lg:flex-nowrap">
          {canLog && <QuickButton vehicle={v} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#2ec4b6] px-4 font-semibold whitespace-nowrap text-[#0e1a2b] transition-colors hover:bg-[#43d3c6] sm:flex-none"><Gauge className="size-4" aria-hidden /> {usageCopy(v.type).update}</QuickButton>}
          {canLog && <Link href={`/app/veiculos/${v.id}/checklist`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] px-4 font-semibold text-white ring-1 ring-white/30 transition-colors ring-inset hover:bg-white/10 sm:flex-none"><ClipboardCheck className="size-4" aria-hidden /> Checklist</Link>}
          <Link href={`/app/veiculos/${v.id}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-[10px] px-4 font-semibold whitespace-nowrap text-white transition-colors hover:bg-white/10 sm:flex-none">Abrir veículo <ChevronRight className="size-4" aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}
