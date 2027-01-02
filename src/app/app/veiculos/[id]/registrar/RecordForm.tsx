"use client";
import { useState } from "react";
import { UploadStatus } from "@/components/ui/UploadStatus";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { Plus, Trash2 } from "lucide-react";
import { Field, FormError, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { DOC_TYPE_LABEL, PERFORMER_LABEL, SYSTEM_LABEL } from "@/lib/labels";
import { MAX_UPLOAD_TOTAL_BYTES } from "@/lib/upload-limits";
import type { CatalogItem, VehicleSystem, VehicleType } from "@/lib/types";
import { formatUsage, isWatercraft, usageCopy } from "@/lib/usage";
import type { ActionState } from "../../actions";

export function RecordForm({ action, catalog, today, currentKm, type, providers, preselected }: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  catalog: CatalogItem[];
  today: string;
  currentKm: number;
  type: VehicleType;
  /** Oficinas e profissionais já usados neste veículo: viram sugestão. */
  providers: string[];
  preselected?: string;
}) {
  const { state, pending, upload, props: formProps } = useKeepAction<ActionState>(action, undefined);
  const [performer, setPerformer] = useState("workshop");
  const [parts, setParts] = useState<number[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set(preselected ? [preselected] : []));
  const fe = state?.fieldErrors ?? {};
  const systems = [...new Set(catalog.map((c) => c.system))] as VehicleSystem[];

  const toggle = (id: string) => {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    setOwnTitle((t) => (t?.trim() ? t : null)); // campo vazio volta a receber a sugestão
  };
  const suggestedTitle = catalog.filter((c) => selected.has(c.id)).map((c) => c.name).join(" + ").slice(0, 160);
  // Título digitado pela pessoa (null = ainda é o sugerido). Marcar itens nunca apaga o que ela escreveu.
  const [ownTitle, setOwnTitle] = useState<string | null>(null);

  return (
    <form {...formProps} className="space-y-8">
      <section>
        <h2 className="mb-1 text-sm font-bold">Quais itens foram feitos?</h2>
        <p className="mb-3 text-[13px] text-slate-500">Nos itens com intervalo configurado, a contagem recomeça a partir desta data e {isWatercraft(type) ? "destas horas de motor" : "quilometragem"}.</p>
        <div className="space-y-4">
          {systems.map((sys) => (
            <div key={sys}>
              <div className="mb-2 text-[13px] font-semibold text-slate-700">{SYSTEM_LABEL[sys]}</div>
              <div className="flex flex-wrap gap-2">
                {catalog.filter((c) => c.system === sys).map((c) => (
                  <label key={c.id} className={`relative inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm ring-1 ring-inset transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500 ${selected.has(c.id) ? "bg-brand-600 text-white ring-brand-600" : "bg-panel text-slate-700 ring-slate-200 hover:ring-slate-300"}`}>
                    <input type="checkbox" name="catalog_ids" value={c.id} checked={selected.has(c.id)} onChange={() => toggle(c.id)} className="sr-only" />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3">
          <Field label="Título do serviço" htmlFor="title" required error={fe.title}>
            <Input id="title" name="title" value={ownTitle ?? suggestedTitle} onChange={(e) => setOwnTitle(e.target.value)} required maxLength={160} placeholder={isWatercraft(type) ? "Ex.: Revisão das 100 horas" : "Ex.: Revisão dos 40.000 km"} />
          </Field>
        </div>
        <Field label="Data" htmlFor="performed_at" required error={fe.performed_at}><Input id="performed_at" name="performed_at" type="date" max={today} defaultValue={today} required /></Field>
        <Field label={usageCopy(type).atService} htmlFor="km" required error={fe.km} hint={`Atual: ${formatUsage(currentKm, type)}`}><Input id="km" name="km" inputMode="numeric" required className="num" defaultValue={currentKm} /></Field>
        <Field label="Quem realizou" htmlFor="performer_type">
          <Select id="performer_type" name="performer_type" value={performer} onChange={(e) => setPerformer(e.target.value)}>
            {Object.entries(PERFORMER_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        {performer !== "self" && <Field label="Oficina ou profissional" htmlFor="provider_name"><Input id="provider_name" name="provider_name" maxLength={160} list={providers.length ? "provider_options" : undefined} autoComplete="off" />{providers.length > 0 && <datalist id="provider_options">{providers.map((p) => <option key={p} value={p} />)}</datalist>}</Field>}
        <Field label="Mão de obra (R$)" htmlFor="labor_cost" error={fe.labor_cost}><Input id="labor_cost" name="labor_cost" inputMode="decimal" className="num" placeholder="0,00" /></Field>
        <Field label="Peças (R$)" htmlFor="parts_cost" error={fe.parts_cost}><Input id="parts_cost" name="parts_cost" inputMode="decimal" className="num" placeholder="0,00" /></Field>
        <div className="sm:col-span-2 lg:col-span-3"><Field label="Descrição do serviço" htmlFor="description"><Textarea id="description" name="description" maxLength={4000} /></Field></div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold">Peças utilizadas</h2>
          <button type="button" onClick={() => setParts((p) => [...p, Date.now()])} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm text-brand-700 hover:bg-brand-50"><Plus className="size-4" /> Adicionar peça</button>
        </div>
        {parts.length === 0 && <p className="text-[13px] text-slate-500">Opcional: marca, referência e garantia ajudam no controle de garantias.</p>}
        <div className="space-y-3" data-invalid={(!pending && fe.parts) || undefined}>
          {parts.map((key) => (
            <div key={key} className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[2fr_1fr_1fr_80px_100px_auto]">
              <Input name="part_name" placeholder="Peça" aria-label="Peça" required />
              <Input name="part_brand" placeholder="Marca" aria-label="Marca" />
              <Input name="part_reference" placeholder="Código/ref." aria-label="Referência" />
              <Input name="part_quantity" placeholder="Qtd" aria-label="Quantidade" defaultValue="1" className="num" />
              <Input name="part_warranty" placeholder="Garantia (meses)" aria-label="Garantia em meses" inputMode="numeric" className="num" />
              <button type="button" onClick={() => setParts((p) => p.filter((k) => k !== key))} className="grid min-h-11 place-items-center rounded-lg text-slate-500 hover:bg-panel hover:text-status-overdue-ink" aria-label="Remover peça"><Trash2 className="size-4" /></button>
            </div>
          ))}
        </div>
        {!pending && fe.parts && <p role="alert" className="mt-2 text-[13px] text-status-overdue-ink">{fe.parts}</p>}
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <h2 className="text-sm font-bold sm:col-span-2">Anexos</h2>
        <Field label="Arquivos" htmlFor="files" hint="Notas fiscais, recibos, OS, laudos, fotos e garantias. PDF ou imagem, até 15 MB cada e 30 MB no total.">
          <Input id="files" name="files" type="file" multiple onChange={(e) => {
            const total = [...(e.target.files ?? [])].reduce((sum, f) => sum + f.size, 0);
            e.target.setCustomValidity(total > MAX_UPLOAD_TOTAL_BYTES ? "Os arquivos somam mais de 30 MB. Envie menos arquivos agora e os outros em Documentos." : "");
            e.target.reportValidity();
          }} accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" />
        </Field>
        <Field label="Tipo principal dos anexos" htmlFor="doc_type">
          <Select id="doc_type" name="doc_type" defaultValue="invoice">
            {Object.entries(DOC_TYPE_LABEL).filter(([k]) => !["registration", "insurance"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <div className="sm:col-span-2"><Field label="Observações" htmlFor="notes"><Textarea id="notes" name="notes" maxLength={2000} className="min-h-16" /></Field></div>
      </section>

      <UploadStatus upload={upload} />
      {!pending && <FormError message={state?.error} />}
      <div className="flex justify-end"><SubmitButton pending={pending} pendingText="Registrando…">Registrar manutenção</SubmitButton></div>
    </form>
  );
}
