"use client";
import { addOrderFiles } from "@/app/app/oficina/balcao-actions";
import { Field, Input, Select } from "@/components/ui/form";
import { ORDER_FILE_KINDS, ORDER_FILE_LABEL } from "@/lib/walk-in";
import { KeepForm } from "./KeepForm";
import { PhotoInput } from "./PhotoInput";

export function OrderFileForm({ soId, delivered }: { soId: string; delivered: boolean }) {
  return (
    <KeepForm action={addOrderFiles} submitLabel="Guardar arquivos" pendingText="Enviando…" variant="secondary" resetOnOk>
      <input type="hidden" name="id" value={soId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Momento ou tipo" htmlFor="file-kind"><Select id="file-kind" name="kind" defaultValue={delivered ? "invoice" : "before"}>{ORDER_FILE_KINDS.map((k) => <option key={k} value={k}>{ORDER_FILE_LABEL[k]}</option>)}</Select></Field>
        <Field label="Legenda (opcional)" htmlFor="file-note"><Input id="file-note" name="note" maxLength={300} placeholder="Ex.: pastilha gasta" /></Field>
      </div>
      <PhotoInput name="photos" max={10} label="Fotos" hint="Até 10 por vez. A localização da foto é removida." />
      <Field label="Documentos (PDF ou foto)" htmlFor="file-docs" hint="Nota fiscal, laudo ou relatório. Até 5 por vez, 15 MB cada."><Input id="file-docs" name="documents" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" /></Field>
      <label className="flex min-h-11 items-center gap-2.5 text-[15px]"><input type="checkbox" name="visible" defaultChecked className="size-5 shrink-0" /> O cliente pode ver</label>
    </KeepForm>
  );
}
