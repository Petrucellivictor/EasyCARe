"use client";
import { useState } from "react";
import { recordAnswer } from "@/app/app/oficina/balcao-actions";
import { Field, Input, Select } from "@/components/ui/form";
import { formatBRL, itemTotalCents } from "@/lib/format";
import type { ServiceOrderItem } from "@/lib/types";
import { KeepForm } from "./KeepForm";

/** Resposta que o cliente deu por telefone ou no balcão. Não finge ser do cliente: fica no nome de quem registrou. */
export function RecordAnswerForm({ soId, seen, items }: { soId: string; seen: string; items: ServiceOrderItem[] }) {
  const [decision, setDecision] = useState("approve");
  return (
    <KeepForm action={recordAnswer} submitLabel="Registrar resposta" variant="secondary">
      <input type="hidden" name="id" value={soId} /><input type="hidden" name="seen" value={seen} />
      <Field label="O que o cliente respondeu" htmlFor="ra-decision"><Select id="ra-decision" name="decision" value={decision} onChange={(e) => setDecision(e.target.value)}><option value="approve">Aprovou os itens marcados</option><option value="reject">Recusou todo o orçamento</option></Select></Field>
      {decision === "approve" && (
        <fieldset className="min-w-0"><legend className="mb-1.5 text-[15px] font-semibold text-slate-800">Itens aprovados</legend>
          <p className="mb-1 text-[13px] text-slate-600">O que ficar desmarcado entra como recusado.</p>
          <ul className="divide-y divide-slate-200">{items.map((i) => <li key={i.id}><label className="flex min-h-12 cursor-pointer items-center gap-3 text-[15px]"><input type="checkbox" name="approved" value={i.id} className="size-5 shrink-0" /><span className="min-w-0 flex-1">{i.description}</span><span className="num font-semibold">{formatBRL(itemTotalCents(i))}</span></label></li>)}</ul>
        </fieldset>
      )}
      <Field name="note" label="Como o cliente respondeu" htmlFor="ra-note" hint="Fica na OS com o seu nome. O cliente lê esta frase no link, sem o seu nome." required><Input id="ra-note" name="note" required minLength={5} maxLength={1000} placeholder="Ex.: por telefone, às 15h" /></Field>
    </KeepForm>
  );
}
