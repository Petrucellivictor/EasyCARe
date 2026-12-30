"use client";
import { useEffect, useRef, useState } from "react";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import type { VehicleType } from "@/lib/types";

export interface PickVehicle { id: string; type: VehicleType; name: string; detail: string; title: string }

/** Escolha do veículo da garagem. Sugere o título enquanto a pessoa não escrever o dela. */
export function VehiclePicker({ vehicles, initial, titleField }: { vehicles: PickVehicle[]; initial?: string; titleField: string }) {
  const [chosen, setChosen] = useState(vehicles.find((v) => v.id === initial)?.id ?? (vehicles.length === 1 ? vehicles[0].id : ""));
  const suggested = useRef("");
  useEffect(() => {
    const input = document.getElementById(titleField);
    const v = vehicles.find((x) => x.id === chosen);
    if (!(input instanceof HTMLInputElement) || !v) return;
    if (input.value === "" || input.value === suggested.current) input.value = suggested.current = v.title;
  }, [chosen, vehicles, titleField]);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-slate-800">Veículo da garagem <span className="text-accent-600" aria-hidden>*</span></legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {vehicles.map((v) => (
          <label key={v.id} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-[16px] p-3 ring-1 transition ring-inset has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500 ${chosen === v.id ? "bg-accent-50 ring-2 ring-accent-500" : "ring-slate-200 hover:ring-slate-300"}`}>
            <input type="radio" name="vehicle_id" value={v.id} checked={chosen === v.id} onChange={() => setChosen(v.id)} required className="sr-only" />
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-panel text-brand-700 ring-1 ring-slate-200"><VehicleTypeIcon type={v.type} className="size-5" /></span>
            <span className="min-w-0"><span className="block truncate text-sm font-bold">{v.name}</span><span className="num block truncate text-xs text-slate-600">{v.detail}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
