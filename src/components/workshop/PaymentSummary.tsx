import { Card } from "@/components/ui/primitives";
import { formatBRL, formatDate } from "@/lib/format";
import { netCents, paymentBalance, PAYMENT_METHOD_LABEL, type PaymentSummaryData } from "@/lib/order-payments";

/** O que o cliente pagou, como a oficina registrou. Só aparece quando há registro. */
export function PaymentSummary({ data, canceled, className = "" }: { data: PaymentSummaryData; canceled: boolean; className?: string }) {
  const list = data.entries.map((e) => ({ ...e, voided_at: null }));
  const b = paymentBalance(data.total_cents, list), label = { due: "Falta pagar", extra: "Pago a mais", refunded: "Devolvido a você", settled: "Tudo pago" }[b.kind];
  return (
    <Card className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-[22px] font-bold">Pagamento</h2>
        <p className="text-[15px] font-semibold">{canceled ? <>Pago <span className="num text-[20px]">{formatBRL(netCents(list))}</span></> : <>{label}{b.cents > 0 && <> <span className="num text-[20px]">{formatBRL(b.cents)}</span></>}</>}</p>
      </div>
      <ul className="mt-2 divide-y divide-slate-200 text-[15px]" aria-label="Pagamentos registrados">
        {list.map((p, i) => (
          <li key={i} className="flex justify-between gap-4 py-2"><span>{p.kind === "refund" && "Devolvido a você, "}{PAYMENT_METHOD_LABEL[p.method]}, <span className="num">{formatDate(p.paid_on)}</span></span><span className="num font-semibold">{p.kind === "refund" && "− "}{formatBRL(p.amount_cents)}</span></li>
        ))}
      </ul>
      <p className="mt-2 text-[15px] text-slate-600">Valores registrados pela oficina, sobre o que você aprovou. O pagamento é feito direto com ela.</p>
    </Card>
  );
}
