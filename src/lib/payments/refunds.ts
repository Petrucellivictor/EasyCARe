import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AsaasError, getPayment, maybeCreated, refundBankSlip, refundPayment, type GatewayPayment } from "./asaas";

export type RefundState = "sending" | "processing" | "awaiting_payer" | "done" | "failed";
interface RefundRow { id: string; gateway_payment_id: string; amount_cents: number; method: string; reason: string; state: RefundState; requested_at: string }
export interface AdminRefund {
  payment_id: string; org_name: string; owner_email: string | null; gateway_payment_id: string; amount_cents: number; method: string | null; payment_status: string; paid_at: string;
  refund_id: string | null; state: RefundState | null; reason: string | null; error: string | null; request_url: string | null; requested_at: string | null; done_at: string | null; requested_by_name: string | null;
}

/** Sem resposta, só depois deste tempo sem devolução no gateway o pedido é dado como não recebido. */
const NO_ANSWER_MS = 10 * 60_000;

/** Pagamentos a devolver e devoluções em andamento ou recentes. Financeiro e administradores (o banco confere). */
export async function listRefunds(supabase: SupabaseClient): Promise<AdminRefund[]> {
  const { data, error } = await supabase.rpc("admin_refunds");
  if (error) throw new Error(error.message);
  return data as AdminRefund[];
}
export const needsRefund = (r: AdminRefund) => r.state === null || r.state === "failed";

/** O que a cobrança no gateway diz sobre um pedido nosso. Null: nada mudou. */
export function refundOutcome(p: GatewayPayment, r: Pick<RefundRow, "amount_cents" | "method" | "state">, ageMs: number): { state: RefundState; error?: string } | null {
  const total = (status: string) => Math.round(p.refunds.filter((x) => x.status === status).reduce((a, x) => a + x.value, 0) * 100);
  if (p.status === "REFUNDED" || total("DONE") >= r.amount_cents) return { state: "done" };
  if (p.refunds.some((x) => x.status === "PENDING") || p.status === "REFUND_IN_PROGRESS" || p.status === "REFUND_REQUESTED") {
    const state = r.method === "boleto" ? "awaiting_payer" : "processing";
    return state === r.state ? null : { state };
  }
  if (r.state === "sending") return ageMs > NO_ANSWER_MS ? { state: "failed", error: "O Asaas não recebeu o pedido. Nada foi devolvido." } : null;
  if (p.refunds.length > 0 && p.refunds.every((x) => x.status === "CANCELLED")) return { state: "failed", error: "O Asaas cancelou a devolução. O valor não voltou para quem pagou." };
  return null;
}

async function load(admin: SupabaseClient, id: string): Promise<RefundRow> {
  const { data, error } = await admin.from("payment_refunds").select("id, gateway_payment_id, amount_cents, method, reason, state, requested_at").eq("id", id).single<RefundRow>();
  if (error) throw new Error(error.message);
  return data;
}
async function settle(admin: SupabaseClient, id: string, state: RefundState, error?: string | null, url?: string | null): Promise<RefundState> {
  const { data, error: e } = await admin.rpc("settle_payment_refund", { p_id: id, p_state: state, p_error: error ?? null, p_url: url ?? null });
  if (e) throw new Error(e.message);
  return data as RefundState;
}

/**
 * Envia ao gateway um pedido já registrado por request_payment_refund(). Chamar uma única vez, logo depois do clique.
 * Recusa clara encerra o pedido. Sem resposta, ele fica em "sending" e trava outro pedido até a conferência.
 */
export async function sendRefund(admin: SupabaseClient, id: string): Promise<{ state: RefundState; error?: string }> {
  const r = await load(admin, id);
  if (r.state !== "sending") return { state: r.state };
  let url: string | null = null;
  try {
    if (r.method === "boleto") url = await refundBankSlip(r.gateway_payment_id);
    else await refundPayment(r.gateway_payment_id, { value: r.amount_cents / 100, description: "Pagamento recebido depois do cancelamento da assinatura" });
  } catch (e) {
    console.error("[easycare] devolução", id, e instanceof Error ? e.message : e);
    if (maybeCreated(e)) return { state: "sending" };
    const error = e instanceof AsaasError ? e.detail : "A cobrança pelo Asaas está desligada.";
    return { state: await settle(admin, id, "failed", error), error };
  }
  return { state: await settle(admin, id, r.method === "boleto" ? "awaiting_payer" : "processing", null, url) };
}

/** Pergunta ao gateway como está o pedido. Só lê lá: nunca envia uma devolução. */
export async function checkRefund(admin: SupabaseClient, id: string, now = Date.now()): Promise<RefundState> {
  const r = await load(admin, id);
  if (r.state === "done" || r.state === "failed") return r.state;
  const outcome = refundOutcome(await getPayment(r.gateway_payment_id), r, now - Date.parse(r.requested_at));
  return outcome ? settle(admin, id, outcome.state, outcome.error) : r.state;
}

/** Tarefa diária: atualiza os pedidos abertos, caso um aviso do gateway tenha se perdido. */
export async function checkOpenRefunds(admin: SupabaseClient): Promise<{ open: number; done: number; failed: number }> {
  const { data, error } = await admin.from("payment_refunds").select("id").in("state", ["sending", "processing", "awaiting_payer"]).order("updated_at").limit(50);
  if (error) throw new Error(error.message);
  const out = { open: 0, done: 0, failed: 0 };
  let broken = 0;
  for (const { id } of data as { id: string }[]) {
    try {
      const s = await checkRefund(admin, id);
      if (s === "done" || s === "failed") out[s]++; else out.open++;
    } catch (e) { broken++; console.error("[easycare] conferência de devolução", id, e instanceof Error ? e.message : e); }
  }
  if (broken) throw new Error(`Devoluções não conferidas: ${broken}`);
  return out;
}
