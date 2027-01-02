"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, OctagonX } from "lucide-react";
import { Field, FormError, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/primitives";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { CHECK_RESULT_LABEL, CHECK_STATUS_LABEL, checklistResult, type CheckItemDef, type CheckStatus } from "@/lib/checklist";
import type { VehicleType } from "@/lib/types";
import { formatUsage, usageCopy } from "@/lib/usage";
import type { ChecklistState } from "@/app/app/veiculos/checklist-actions";

const OPTION_CLS: Record<CheckStatus, string> = {
  ok: "peer-checked:bg-status-ok peer-checked:text-white",
  attention: "peer-checked:bg-status-soon peer-checked:text-[#1f1a05]",
  fail: "peer-checked:bg-status-overdue peer-checked:text-white",
  na: "peer-checked:bg-slate-600 peer-checked:text-panel",
};
const RESULT_UI = {
  ok: { icon: CheckCircle2, cls: "bg-status-ok/12 text-status-ok-ink", ink: "text-status-ok-ink" },
  attention: { icon: CircleAlert, cls: "bg-status-soon/15 text-status-soon-ink", ink: "text-status-soon-ink" },
  blocked: { icon: OctagonX, cls: "bg-status-overdue/12 text-status-overdue-ink", ink: "text-status-overdue-ink" },
} as const;

type Props = { action: (s: ChecklistState, f: FormData) => Promise<ChecklistState>; items: CheckItemDef[]; currentKm: number; type: VehicleType };

export function ChecklistForm({ action, items, currentKm, type }: Props) {
  const { state, pending, props } = useKeepAction<ChecklistState>(action, undefined);
  // Depois de salvar, recomeça o formulário (a chave muda a cada envio bem-sucedido).
  return <ChecklistFields key={state?.savedAt ?? "new"} state={state} pending={pending} formProps={props} items={items} currentKm={currentKm} type={type} />;
}

function ChecklistFields({ state, pending, formProps, items, currentKm, type }: { state: ChecklistState; pending: boolean; formProps: ReturnType<typeof useKeepAction<ChecklistState>>["props"]; items: CheckItemDef[]; currentKm: number; type: VehicleType }) {
  const [answers, setAnswers] = useState<Record<string, CheckStatus>>({});
  const groups = useMemo(() => [...new Set(items.map((i) => i.group))], [items]);
  const answered = Object.keys(answers).length;
  const result = answered === items.length ? checklistResult(Object.values(answers)) : null;

  return (
    <form {...formProps} className="space-y-6">
      {state?.ok && <Notice tone="success">{state.ok}</Notice>}
      {groups.map((g) => (
        <fieldset key={g} className="space-y-3">
          <legend className="mb-2 text-[17px] font-semibold">{g}</legend>
          {items.filter((i) => i.group === g).map((i) => {
            const a = answers[i.key];
            return (
              <div key={i.key} className="rounded-xl border border-slate-200 bg-panel p-4">
                <div className="mb-3">
                  <div id={`lbl_${i.key}`} className="font-semibold">{i.label}</div>
                  {i.hint && <p className="mt-0.5 text-[13px] text-slate-500">{i.hint}</p>}
                </div>
                <div role="radiogroup" aria-labelledby={`lbl_${i.key}`} className="grid grid-cols-4 gap-1.5">
                  {(["ok", "attention", "fail", "na"] as const).map((s) => (
                    <label key={s} className="relative">
                      <input type="radio" name={`status_${i.key}`} value={s} required className="peer sr-only"
                        onChange={() => setAnswers((prev) => ({ ...prev, [i.key]: s }))} />
                      <span className={`flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] bg-slate-100 px-1 text-center text-[13px] font-bold text-slate-600 transition peer-focus-visible:ring-2 peer-focus-visible:ring-brand-700 ${OPTION_CLS[s]}`}>
                        {s === "na" ? "N/A" : CHECK_STATUS_LABEL[s]}
                      </span>
                    </label>
                  ))}
                </div>
                {(a === "attention" || a === "fail") && (
                  <div className="mt-3">
                    <label htmlFor={`note_${i.key}`} className="sr-only">O que encontrou em {i.label}</label>
                    <Input id={`note_${i.key}`} name={`note_${i.key}`} required minLength={3} maxLength={300} placeholder="O que você encontrou?" />
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      ))}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`${usageCopy(type).now} (opcional)`} htmlFor="ck_km" error={state?.fieldErrors?.km} hint={`Atual: ${formatUsage(currentKm, type)}`}>
          <Input id="ck_km" name="km" inputMode="numeric" className="num" placeholder={String(currentKm)} />
        </Field>
        <Field label="Observações (opcional)" htmlFor="ck_notes"><Textarea id="ck_notes" name="notes" rows={2} maxLength={1000} /></Field>
      </div>

      <div className="sticky bottom-24 z-10 rounded-xl bg-rail p-3 text-white shadow-lg sm:bottom-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div aria-live="polite" className="text-sm">
            {result ? (() => { const R = RESULT_UI[result]; return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold bg-white ${R.ink}`}><R.icon className="size-4" /> {CHECK_RESULT_LABEL[result]}</span>; })()
              : <span className="text-white/75"><span className="num">{answered}</span> de <span className="num">{items.length}</span> itens respondidos</span>}
          </div>
          <SubmitButton pending={pending} variant="accent" pendingText="Salvando…">Salvar checklist</SubmitButton>
        </div>
        {state?.error && <div className="mt-2"><FormError message={state.error} /></div>}
      </div>
    </form>
  );
}
