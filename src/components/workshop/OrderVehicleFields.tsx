"use client";
import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/form";
import type { VehicleType } from "@/lib/types";
import { usageCopy, usageUnit } from "@/lib/usage";

/** Veículo e uso na entrada da OS: a medida (km ou horas de motor) acompanha o veículo escolhido. */
export function OrderVehicleFields({ vehicles, preset }: { vehicles: { id: string; label: string; type: VehicleType }[]; preset: string }) {
  const [id, setId] = useState(preset || (vehicles.length === 1 ? vehicles[0].id : ""));
  const type = vehicles.find((v) => v.id === id)?.type ?? "other";
  return (
    <>
      <Field label="Veículo" htmlFor="vehicle_id" required>
        <Select id="vehicle_id" name="vehicle_id" value={id} onChange={(e) => setId(e.target.value)} required>
          <option value="" disabled>Selecione</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </Select>
      </Field>
      <Field label={usageCopy(type).entry} htmlFor="entry_km" hint={usageUnit(type) === "h" ? "Conforme o horímetro, em horas inteiras." : "Conforme o painel do veículo."}>
        <Input id="entry_km" name="entry_km" inputMode="numeric" className="num" />
      </Field>
    </>
  );
}
