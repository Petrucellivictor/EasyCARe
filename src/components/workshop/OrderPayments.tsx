import { Card } from "@/components/ui/primitives";
import { Field, Input, Select } from "@/components/ui/form";
import { Fold } from "./Fold";
import { KeepForm } from "./KeepForm";
import { formatBRL, formatDate, todayIso } from "@/lib/format";
import { netCents, paidCents, paymentBalance, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, VOID_REASON_LABEL, VOID_REASONS, type OrderPayment } from "@/lib/order-payments";
import { addPayment, voidPayment } from "@/app/app/oficina/recebimento-actions";

/** Pagamento da OS, anotado pela oficina. `tracked`: falso em OS encerrada antes do controle, que não pode ser dada como em aberto. */
export function OrderPayments({ soId, payments, total, canceled, tracked, canVoid, formKey }: {
  soId: string; payments: OrderPayment[]; total: number; canceled: boolean; tracked: boolean; canVoid: boolean; formKey: string;
}) {
  const paid = paidCents(payments), net = netCents(payments), balance = paymentBalance(total, payments);
  const label = { due: "Falta receber", extra: "Recebido a mais", refunded: "Devolvido", settled: "Tudo recebido" }[balance.kind];
  // Devolver não faz a OS voltar a dever, mas o devolvido pode ser pago de novo.
  const due = Math.max(0, total - paid), extra = Math.max(0, net - total), room = Math.max(0, total - net);
  const unknown = !tracked && paid === 0;
  return (
    <Card id="pagamento" className="scroll-mt-32">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-[22px] font-bold">Pagamento</h2>
          {canceled && net > 0 && <p className="text-[15px] font-semibold">Recebido <span className="num text-[20px]">{formatBRL(net)}</span></p>}
          {paid + total > 0 && !canceled && !unknown && (
            <p className="text-[15px] font-semibold">{label}{balance.cents > 0 && <> <span className="num text-[20px]">{formatBRL(balance.cents)}</span></>}</p>
          )}
        </div>
        {canceled && net > 0 && <p className="mt-1 text-[15px] text-slate-600">A OS foi cancelada com valor recebido. {canVoid ? "Se devolver ao cliente, registre a devolução." : "O responsável ou o gerente registra a devolução."}</p>}
        {payments.length === 0 ? (
          <p className="mt-1 text-[15px] text-slate-600">{total === 0 ? "Registre o que o cliente pagou, inclusive sinal, depois que ele aprovar o orçamento." : unknown ? "Nada registrado. Esta OS é de antes do controle de pagamentos." : "Nenhum pagamento registrado."}</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200 text-[15px]">
            {payments.map((p) => (
              <li key={p.id} className="py-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4">
                  <span className={p.voided_at ? "text-slate-600 line-through" : ""}>{p.kind === "refund" && "Devolvido ao cliente, "}{PAYMENT_METHOD_LABEL[p.method]}, <span className="num">{formatDate(p.paid_on)}</span></span>
                  <span className={`num font-semibold ${p.voided_at ? "text-slate-600 line-through" : ""}`}>{p.kind === "refund" && "- "}{formatBRL(p.amount_cents)}</span>
                </div>
                {p.voided_at ? <p className="text-[13px] text-slate-600">Anulado: {p.void_reason ? VOID_REASON_LABEL[p.void_reason].toLowerCase() : "sem motivo"}</p> : canVoid && (
                  <Fold label={<>Anular<span className="sr-only"> {formatBRL(p.amount_cents)} de {formatDate(p.paid_on)}</span></>}>
                    <KeepForm action={voidPayment} submitLabel="Anular registro" pendingText="Anulando…" variant="danger" className="max-w-sm pt-1 pb-2">
                      <input type="hidden" name="id" value={p.id} /><input type="hidden" name="order" value={soId} />
                      <Field label="Motivo" htmlFor={`void-${p.id}`}><Select id={`void-${p.id}`} name="reason">{VOID_REASONS.map((r) => <option key={r} value={r}>{VOID_REASON_LABEL[r]}</option>)}</Select></Field>
                    </KeepForm>
                  </Fold>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="px-5 pb-4 text-[15px] text-slate-600 sm:px-6">O cliente vê os pagamentos e as devoluções que você registrar. Os anulados não aparecem para ele.</p>
      {!canceled && room > 0 && <PaymentForm kind="payment" soId={soId} formKey={formKey} cents={due || room} />}
      {canVoid && net > 0 && <PaymentForm kind="refund" soId={soId} formKey={formKey} cents={canceled ? net : extra || null} />}
    </Card>
  );
}

/** `cents`: valor sugerido. */
function PaymentForm({ kind, soId, formKey, cents }: { kind: "payment" | "refund"; soId: string; formKey: string; cents: number | null }) {
  const back = kind === "refund", id = (f: string) => `${kind}-${f}`;
  return (
    <Fold label={back ? "Registrar devolução" : "Registrar pagamento"} className="border-t border-slate-200" summaryClassName="flex! min-h-12! justify-between px-5 sm:px-6 hover:bg-slate-50">
      <div className="px-5 pt-2 pb-5 sm:px-6">
        <KeepForm action={addPayment} submitLabel={back ? "Registrar devolução" : "Registrar"} pendingText="Registrando…" variant={back ? "secondary" : "primary"} resetOnOk>
          <input type="hidden" name="order" value={soId} /><input type="hidden" name="key" value={formKey} /><input type="hidden" name="kind" value={kind} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Valor (R$)" htmlFor={id("amount")} required><Input id={id("amount")} name="amount" inputMode="decimal" className="num" defaultValue={cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",")} required /></Field>
            <Field label="Forma" htmlFor={id("method")}><Select id={id("method")} name="method">{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}</Select></Field>
            <Field label={back ? "Devolvido em" : "Recebido em"} htmlFor={id("paid_on")} required><Input id={id("paid_on")} name="paid_on" type="date" defaultValue={todayIso()} max={todayIso()} required /></Field>
          </div>
          <p className="text-[13px] text-slate-600">{back ? "O valor sai do recebido no mês da devolução. A OS não volta a ficar em aberto." : "É só uma anotação da oficina: o EasyCARe não cobra o cliente nem movimenta dinheiro."}</p>
        </KeepForm>
      </div>
    </Fold>
  );
}
