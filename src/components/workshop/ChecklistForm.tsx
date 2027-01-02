"use client";
import { saveChecklist } from "@/app/app/oficina/actions";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { CHECKLIST_ITEM_STATUS, workshopChecklist } from "@/lib/labels";
import { usageCopy, usageUnit } from "@/lib/usage";
import type { ChecklistKind, FuelType, VehicleType } from "@/lib/types";
import type { Checklist } from "./ChecklistView";
import { KeepForm } from "./KeepForm";
import { PhotoInput } from "./PhotoInput";

/** Preenchimento do checklist pela oficina, com foto por item e fotos gerais. */
export function ChecklistForm({ soId, kind, checklist: ck, entryKm, type, fuel }: { soId: string; kind: ChecklistKind; checklist?: Checklist; entryKm: number | null; type: VehicleType; fuel: FuelType | null }) {
  const photosLeft = 8 - (ck?.checklist_photos.length ?? 0);
  return (
    <KeepForm key={ck?.performed_at ?? "novo"} action={saveChecklist} submitLabel="Salvar checklist" pendingText="Enviando fotos e salvando…" variant="secondary">
      <input type="hidden" name="id" value={soId} /><input type="hidden" name="kind" value={kind} />
      <div className="grid grid-cols-2 gap-3">
        <Field name="km" label={usageUnit(type) === "h" ? usageCopy(type).noun : "Km"} htmlFor={`km-${kind}`}><Input id={`km-${kind}`} name="km" inputMode="numeric" className="num" defaultValue={ck?.km ?? (kind === "check_in" ? entryKm ?? "" : "")} /></Field>
        <Field name="fuel_level" label={fuel === "electric" ? "Bateria (%)" : "Combustível (%)"} htmlFor={`fuel-${kind}`}><Input id={`fuel-${kind}`} name="fuel_level" type="number" min={0} max={100} step={5} className="num" defaultValue={ck?.fuel_level ?? ""} /></Field>
      </div>
      {workshopChecklist(type, fuel).map(({ section, items }) => (
        <fieldset key={section} className="min-w-0">
          <legend className="mb-1 text-[15px] font-bold">{section}</legend>
          <div className="divide-y divide-slate-200">
            {items.map((label, idx) => {
              const prev = ck?.checklist_items.find((i) => i.section === section && i.label === label);
              const key = `${section}::${idx}`;
              return (
                <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5 text-[15px]">
                  <label htmlFor={`s-${kind}-${key}`} className="font-medium">{label}{prev?.photo_path && <span className="block text-[13px] font-normal text-slate-600">com foto; envie outra para trocar</span>}</label>
                  <Select id={`s-${kind}-${key}`} name={`s:${key}`} defaultValue={prev?.status ?? "ok"} className="w-38">
                    {Object.entries(CHECKLIST_ITEM_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                  <div className="col-span-2 flex items-center gap-2">
                    <Input aria-label={`Observação: ${label}`} name={`n:${key}`} maxLength={300} placeholder="Observação (opcional)" defaultValue={prev?.note ?? ""} className="min-h-11 py-1.5" />
                    <PhotoInput compact name={`p:${key}`} label={`Foto: ${label}`} />
                  </div>
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
      {photosLeft > 0 && <PhotoInput name="photos" max={photosLeft} label="Fotos gerais do veículo" hint={`${usageUnit(type) === "h" ? "Proa, popa, laterais do casco e painel" : "Frente, traseira, laterais e painel"}. Cabem mais ${photosLeft}.`} />}
      <Field label="Observações gerais" htmlFor={`notes-${kind}`}><Textarea id={`notes-${kind}`} name="notes" defaultValue={ck?.notes ?? ""} maxLength={2000} className="min-h-16" /></Field>
    </KeepForm>
  );
}
