"use client";
import { useState } from "react";
import type { AskState } from "@/app/app/veiculos/[id]/assistente/actions";
import { safetyAlerts } from "@/lib/ai/safety";
import { Card, Notice } from "@/components/ui/primitives";
import { Field, FormError, SubmitButton, Textarea } from "@/components/ui/form";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { DiagnosisView, SafetyNotice } from "./DiagnosisView";

/** O aviso de segurança aparece enquanto a pessoa escreve, antes e independente da IA. */
export interface AiQuota { month_limit: number; month_left: number; day_left: number }

/** Diz qual limite aperta: o do dia ou o do mês do plano. */
function quotaText(q: AiQuota): string {
  if (q.month_left === 0) return `As ${q.month_limit} consultas deste mês acabaram`;
  if (q.day_left === 0) return "As consultas de hoje acabaram";
  const n = Math.min(q.month_left, q.day_left);
  return `${n} ${n === 1 ? "consulta restante" : "consultas restantes"} ${q.day_left < q.month_left ? "hoje" : "neste mês"} na conta`;
}

export function AssistantForm({ action, quota }: { action: ((s: AskState, f: FormData) => Promise<AskState>) | null; quota: AiQuota }) {
  const [text, setText] = useState("");
  const { state, pending, props } = useKeepAction<AskState>(async (s: AskState, f: FormData) => (action ? action(s, f) : s), undefined);
  const alerts = safetyAlerts(text);
  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <form {...props} className="space-y-4">
          <Field label="O que está acontecendo?" htmlFor="symptom" hint="Conte quando aparece, se há barulho, cheiro ou luz no painel. Não escreva nomes, telefones ou documentos.">
            <Textarea id="symptom" name="symptom" rows={5} minLength={10} maxLength={1500} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: O ar-condicionado demora para gelar quando o carro fica parado no trânsito." />
          </Field>
          <SafetyNotice alerts={alerts} />
          <FormError message={state?.error} />
          {action && <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><SubmitButton pending={pending} pendingText="Analisando… pode levar um minuto">Pedir orientação</SubmitButton><span className="text-sm text-slate-500">{quotaText(quota)}</span></div>}
        </form>
      </Card>
      {state?.answer && <Card className="animate-fade-up p-5 sm:p-6"><DiagnosisView d={state.answer} />{state.notSaved && <div className="mt-4"><Notice tone="warn">Não foi possível guardar esta resposta no histórico.</Notice></div>}</Card>}
    </div>
  );
}
