"use client";
import { useState } from "react";
import { respondAppointment } from "@/app/app/oficina/actions";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/primitives";
import type { OpeningHours } from "@/lib/types";
import { proposalHoursWarning } from "@/lib/workshop-hours";

/** Primeira proposta ou troca da que o cliente ainda não respondeu (`current`). Fora do expediente avisa, sem impedir. */
export function ProposeTimeForm({ id, hours, minutes, current = "" }: { id: string; hours: OpeningHours | null; minutes: number; current?: string }) {
  const [start, setStart] = useState(current);
  const warning = proposalHoursWarning(hours, start, minutes);
  return (
    <div onReset={() => setStart("")}>
      <ActionForm action={respondAppointment} submitLabel={current ? "Enviar novo horário" : "Propor outro horário"} pendingText="Enviando…" variant="secondary">
        <input type="hidden" name="id" value={id} /><input type="hidden" name="action" value="propose" />
        <Field name="proposed_start" label="Novo horário" htmlFor={`p-${id}`} hint="Horário de Brasília.">
          <Input id={`p-${id}`} type="datetime-local" name="proposed_start" required defaultValue={current} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <div aria-live="polite">{warning && <Notice tone="warn">Atenção: {warning} Você pode propor mesmo assim.</Notice>}</div>
        <Field name="note" label="Observação (opcional)" htmlFor={`pn-${id}`}><Input id={`pn-${id}`} name="note" maxLength={1000} /></Field>
      </ActionForm>
    </div>
  );
}
