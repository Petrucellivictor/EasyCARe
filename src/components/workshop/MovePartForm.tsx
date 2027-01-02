"use client";
import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/form";
import { KeepForm } from "./KeepForm";
import { movePart } from "@/app/app/oficina/pecas/actions";
import { formatQty } from "@/lib/parts";

/** Na contagem, peça já instalada em veículo não entregue não está na prateleira, mas só sai do saldo na entrega. */
export function MovePartForm({ id, requestKey, reserved }: { id: string; requestKey: string; reserved: number }) {
  const [kind, setKind] = useState("in");
  return (
    <KeepForm action={movePart} submitLabel="Registrar" pendingText="Registrando…">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="key" value={requestKey} />
      <div key={requestKey} className="grid gap-4 sm:grid-cols-2">
        <Field label="O que aconteceu" htmlFor="kind"><Select id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="in">Entrada: chegou peça</option><option value="out">Saída: venda, perda ou devolução</option><option value="count">Contagem: quantas há na prateleira</option>
        </Select></Field>
        <Field label={kind === "count" ? "Quantas há na prateleira" : "Quantidade"} htmlFor="move_quantity" required><Input id="move_quantity" name="move_quantity" inputMode="decimal" className="num" required /></Field>
        {kind === "count" && reserved > 0 && <div className="sm:col-span-2"><Field label="Separadas que já saíram da prateleira" htmlFor="installed" hint={`Há ${formatQty(reserved)} separada${reserved === 1 ? "" : "s"} para OS aberta. Informe quantas já estão no veículo, ainda não entregue.`} required><Input id="installed" name="installed" inputMode="decimal" className="num" required /></Field></div>}
      </div>
    </KeepForm>
  );
}
