import { checkRefundAction, refundPaymentAction } from "@/app/admin/actions";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Textarea } from "@/components/ui/form";
import { buttonClass, Card } from "@/components/ui/primitives";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { needsRefund, type AdminRefund, type RefundState } from "@/lib/payments/refunds";

const METHOD: Record<string, string> = { credit_card: "Cartão", pix: "Pix", boleto: "Boleto" };
const STATE: Record<RefundState, string> = {
  sending: "Sem resposta do Asaas. Confira antes de qualquer outra coisa.", processing: "Aceita pelo Asaas, à espera da confirmação.",
  awaiting_payer: "À espera de quem pagou preencher os dados no link do Asaas.", done: "Devolvido, com confirmação do Asaas.", failed: "Não foi devolvido.",
};

/** Por que ainda não dá para devolver por aqui. Null: pode. */
function blocked(r: AdminRefund): string | null {
  if (!r.method || !METHOD[r.method]) return "Esta forma de pagamento precisa ser devolvida pelo painel do Asaas.";
  if (r.method !== "credit_card" && r.payment_status !== "received") return "O dinheiro ainda não entrou na conta Asaas. O botão aparece quando entrar.";
  return null;
}

export function Refunds({ rows, canRefund, enabled }: { rows: AdminRefund[]; canRefund: boolean; enabled: boolean }) {
  if (!rows.length) return null;
  return (
    <Card id="devolver" className="mb-5 scroll-mt-20 p-5">
      <h2 className="mb-1 text-[22px] font-bold">Pagamentos para devolver</h2>
      <p className="mb-2 text-sm text-slate-600">Dinheiro recebido em assinatura já cancelada ou paga em dobro. Nada é devolvido sozinho.</p>
      <ul className="divide-y divide-slate-200 text-sm">
        {rows.map((r) => {
          const why = blocked(r);
          return (
            <li key={r.payment_id} className="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
              <div className="min-w-0">
                <div className="font-semibold"><span className="num">{formatBRL(r.amount_cents)}</span> · {r.org_name}</div>
                <p className="break-words text-slate-600">{r.owner_email ?? "Sem titular"} · {r.method ? METHOD[r.method] ?? "Outra forma" : "Forma não informada"} · pago em <span className="num">{formatDate(r.paid_at)}</span></p>
                <p className="num text-[13px] break-all text-slate-600">Cobrança {r.gateway_payment_id}</p>
                {r.state && r.requested_at && (
                  <div className="mt-2 space-y-1 rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="font-medium">{STATE[r.state]}</p>
                    {r.error && <p className="break-words text-slate-600">Resposta do Asaas: {r.error}</p>}
                    <p className="text-[13px] break-words text-slate-600">Pedido por {r.requested_by_name ?? "pessoa removida"} em <span className="num">{formatDateTime(r.requested_at)}</span>. Motivo: {r.reason}</p>
                    {r.state === "awaiting_payer" && (r.request_url
                      ? <p className="text-slate-700">Envie este link para quem pagou. O dinheiro só volta depois que a pessoa informar a conta e os documentos: <a href={r.request_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold break-all text-brand-700 underline underline-offset-4">{r.request_url}</a></p>
                      : <p className="text-slate-700">Abra a cobrança no painel do Asaas, copie o link do estorno e envie para quem pagou.</p>)}
                  </div>
                )}
              </div>
              {!canRefund ? <p className="text-slate-600">Só o financeiro e o super administrador devolvem.</p>
                : !enabled ? <p className="text-slate-600">A cobrança pelo Asaas está desligada.</p>
                : needsRefund(r) ? (why ? <p className="text-slate-600">{why}</p> : (
                  <details>
                    <summary className={buttonClass("secondary", "w-full cursor-pointer list-none")}>{r.state === "failed" ? "Tentar devolver de novo" : "Devolver"}</summary>
                    <ActionForm action={refundPaymentAction} submitLabel={r.method === "boleto" ? "Abrir pedido de devolução" : `Devolver ${formatBRL(r.amount_cents)}`} pendingText="Enviando ao Asaas…" variant="danger" className="mt-3" submitClassName="w-full">
                      <input type="hidden" name="payment" value={r.payment_id} /><input type="hidden" name="amount" value={r.amount_cents} />
                      <ul className="list-disc space-y-1 pl-5 text-slate-700">
                        <li>Volta o valor total para quem pagou, saindo do saldo da sua conta Asaas. As tarifas já cobradas não voltam.</li>
                        {r.method === "pix" && <li>Se a conta Asaas estiver sem saldo, o Asaas recusa. Coloque saldo e tente de novo.</li>}
                        {r.method === "credit_card" && <li>No cartão, pode levar até 10 dias úteis para aparecer na fatura.</li>}
                        {r.method === "boleto" && <li>No boleto, o Asaas gera um link. Quem pagou precisa preencher os dados da conta e enviar documentos. Sem isso, o dinheiro não volta.</li>}
                      </ul>
                      <Field label="Motivo" htmlFor={`reason-${r.payment_id}`} required><Textarea id={`reason-${r.payment_id}`} name="reason" required minLength={5} maxLength={300} /></Field>
                      <label className="flex min-h-11 items-start gap-3 text-slate-700"><input type="checkbox" name="confirm" required className="mt-0.5 size-5 shrink-0" /><span>Confirmo devolver <strong className="num">{formatBRL(r.amount_cents)}</strong> para a conta <strong>{r.org_name}</strong>. Não pode ser desfeito.</span></label>
                    </ActionForm>
                  </details>
                )) : r.state === "done" ? <p className="text-status-ok-ink">Concluído em <span className="num">{formatDateTime(r.done_at)}</span></p>
                : <ActionForm action={checkRefundAction} submitLabel="Conferir no Asaas" pendingText="Conferindo…" variant="secondary"><input type="hidden" name="id" value={r.refund_id ?? ""} /></ActionForm>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
