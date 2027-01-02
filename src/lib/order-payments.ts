import { z } from "zod";

/** Recebimentos da oficina: o que o cliente pagou por OS, anotado pela oficina. Regras no banco (DT-043). */
export const PAYMENT_METHODS = ["pix", "cash", "debit", "credit", "boleto", "transfer", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  pix: "Pix", cash: "Dinheiro", debit: "Cartão de débito", credit: "Cartão de crédito", boleto: "Boleto", transfer: "Transferência", other: "Outra forma",
};
export const VOID_REASONS = ["wrong_amount", "wrong_method", "wrong_order", "duplicate"] as const;
export type VoidReason = (typeof VOID_REASONS)[number];
export const VOID_REASON_LABEL: Record<VoidReason, string> = {
  wrong_amount: "Valor errado", wrong_method: "Forma ou data errada", wrong_order: "Era de outra OS", duplicate: "Registrado duas vezes",
};

export const PAYMENT_COLUMNS = "id, kind, amount_cents, method, paid_on, voided_at, void_reason";
export interface OrderPayment { id: string; kind: "payment" | "refund"; amount_cents: number; method: PaymentMethod; paid_on: string; voided_at: string | null; void_reason: VoidReason | null }

/** Resumo que o cliente vê, pela conta ou pelo link (DT-045). Nulo: a oficina não registrou nada. */
export const paymentSummary = z.object({
  total_cents: z.number(),
  entries: z.array(z.object({ kind: z.enum(["payment", "refund"]), amount_cents: z.number(), method: z.enum(PAYMENT_METHODS), paid_on: z.string() })),
});
export type PaymentSummaryData = z.infer<typeof paymentSummary>;

type Entry = Pick<OrderPayment, "kind" | "amount_cents" | "voided_at">;
const sum = (list: Entry[], kind: OrderPayment["kind"]) => list.reduce((t, p) => t + (p.voided_at || p.kind !== kind ? 0 : p.amount_cents), 0);
/** Quanto o cliente pagou. Devolução não reabre o saldo, então não entra aqui. */
export const paidCents = (list: Entry[]) => sum(list, "payment");
export const refundedCents = (list: Entry[]) => sum(list, "refund");
/** O que ficou com a oficina. */
export const netCents = (list: Entry[]) => paidCents(list) - refundedCents(list);

/**
 * Como está a conta, igual para a oficina e para o cliente. Devolver não faz a OS voltar a dever,
 * mas também não deixa dizer que está tudo pago.
 */
export function paymentBalance(total: number, list: Entry[]): { kind: "due" | "extra" | "refunded" | "settled"; cents: number } {
  const paid = paidCents(list), net = netCents(list);
  if (paid < total) return { kind: "due", cents: total - paid };
  if (net > total) return { kind: "extra", cents: net - total };
  if (net < paid && net < total) return { kind: "refunded", cents: paid - net };
  return { kind: "settled", cents: 0 };
}

/** Saldo por forma de pagamento, da maior para a menor. Anulado não conta. */
export function byMethod(list: (Entry & Pick<OrderPayment, "method">)[]): { method: PaymentMethod; cents: number }[] {
  return PAYMENT_METHODS.map((method) => ({ method, cents: netCents(list.filter((p) => p.method === method)) })).filter((m) => m.cents !== 0).sort((a, b) => b.cents - a.cents);
}

/** "AAAA-MM" válido até o mês de hoje; senão, o mês de hoje. */
export function readMonth(raw: string | undefined, today: string): string {
  const now = today.slice(0, 7);
  return raw && /^20\d{2}-(0[1-9]|1[0-2])$/.test(raw) && raw <= now ? raw : now;
}
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
