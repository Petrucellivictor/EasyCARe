import { z } from "zod";

/**
 * Leitura dos eventos de cobrança do Asaas.
 * Nomes e significados: https://docs.asaas.com/docs/webhook-para-cobrancas
 */
const text = z.string().max(500).nullish();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}/).transform((v) => v.slice(0, 10)).nullish();

const paymentSchema = z.object({
  id: z.string().min(1).max(100), subscription: z.string().min(1).max(100).nullish(), status: z.string().max(60),
  value: z.number().finite().min(0).max(10_000_000), billingType: text,
  dueDate: date, paymentDate: date, confirmedDate: date, clientPaymentDate: date, invoiceUrl: z.url({ protocol: /^https?$/ }).max(1000).nullish(),
});
export const webhookSchema = z.object({
  id: z.string().min(1).max(200), event: z.string().min(1).max(100),
  dateCreated: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).nullish(),
  payment: paymentSchema.nullish(),
}).refine((e) => !e.event.startsWith("PAYMENT_") || e.payment != null, "Evento de cobrança sem a cobrança.");
export type AsaasWebhook = z.infer<typeof webhookSchema>;

export type PaymentEffect = "paid" | "overdue" | "reversed" | "none";
type PaymentStatus = "pending" | "confirmed" | "received" | "overdue" | "refunded" | "canceled";

/** Só estes eventos mexem no plano. Os demais apenas atualizam o registro da cobrança. */
const EFFECT: Record<string, PaymentEffect> = {
  PAYMENT_CONFIRMED: "paid", PAYMENT_RECEIVED: "paid",
  PAYMENT_OVERDUE: "overdue",
  PAYMENT_REFUNDED: "reversed", PAYMENT_CHARGEBACK_REQUESTED: "reversed", PAYMENT_RECEIVED_IN_CASH_UNDONE: "reversed",
};
const STATUS: Record<string, PaymentStatus> = {
  PENDING: "pending", CONFIRMED: "confirmed", RECEIVED: "received", RECEIVED_IN_CASH: "received", OVERDUE: "overdue", REFUNDED: "refunded",
};

/** Traduz o evento para os parâmetros de apply_gateway_payment(). As datas vão como dia, e o banco as grava no fuso de Brasília. */
export function toGatewayPayment(e: AsaasWebhook) {
  const p = e.payment;
  const effect = EFFECT[e.event] ?? "none";
  const status: PaymentStatus | null = !p ? null
    : effect === "paid" ? (e.event === "PAYMENT_RECEIVED" ? "received" : "confirmed")
    : effect === "overdue" ? "overdue"
    : effect === "reversed" ? "refunded"
    : e.event === "PAYMENT_DELETED" ? "canceled"
    // Situações que o nosso registro não distingue mantêm o valor atual (null).
    : STATUS[p.status] ?? null;
  return {
    p_event_id: e.id, p_event_type: e.event, p_event_at: e.dateCreated ?? null, p_effect: effect,
    p_payment: p?.id ?? null, p_subscription: p?.subscription ?? null, p_amount_cents: p ? Math.round(p.value * 100) : null, p_status: status,
    p_method: p?.billingType?.toLowerCase() ?? null, p_due: p?.dueDate ?? null,
    p_paid: effect === "paid" ? p?.paymentDate ?? p?.clientPaymentDate ?? p?.confirmedDate ?? null : null, p_invoice_url: p?.invoiceUrl ?? null,
  };
}
