"use client";
import { useActionState, useState } from "react";
import type { AskState } from "@/app/app/veiculos/[id]/assistente/actions";
import { safetyAlerts } from "@/lib/ai/safety";
import { Card, Notice } from "@/components/ui/primitives";
import { Field, FormError, SubmitButton, Textarea } from "@/components/ui/form";
import { DiagnosisView, SafetyNotice } from "./DiagnosisView";

/** O aviso de segurança aparece enquanto a pessoa escreve, antes e independente da IA. */
export function AssistantForm({ action, remaining }: { action: ((s: AskState, f: FormData) => Promise<AskState>) | null; remaining: number }) {
  const [text, setText] = useState("");
  const [state, run] = useActionState(async (s: AskState, f: FormData) => (action ? action(s, f) : s), undefined);
  const alerts = safetyAlerts(text);
  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <form action={run} className="space-y-4">
          <Field label="O que está acontecendo?" htmlFor="symptom" hint="Conte quando aparece, se há barulho, cheiro ou luz no painel. Não escreva nomes, telefones ou documentos.">
            <Textarea id="symptom" name="symptom" rows={5} minLength={10} maxLength={1500} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: O ar-condicionado demora para gelar quando o carro fica parado no trânsito." />
          </Field>
          <SafetyNotice alerts={alerts} />
          <FormError message={state?.error} />
          {action && <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><SubmitButton pendingText="Analisando… pode levar um minuto">Pedir orientação</SubmitButton><span className="text-sm text-slate-500">{remaining > 0 ? `${remaining} ${remaining === 1 ? "consulta restante" : "consultas restantes"} hoje na conta` : "As consultas de hoje acabaram"}</span></div>}
        </form>
      </Card>
      {state?.answer && <Card className="animate-fade-up p-5 sm:p-6"><DiagnosisView d={state.answer} />{state.notSaved && <div className="mt-4"><Notice tone="warn">Não foi possível guardar esta resposta no histórico.</Notice></div>}</Card>}
    </div>
  );
}
