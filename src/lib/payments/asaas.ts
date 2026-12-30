import "server-only";
import { timingSafeEqual } from "node:crypto";
import { integrations, serverEnv } from "@/lib/env";

/**
 * Integração com o Asaas (cobrança recorrente no Brasil: Pix, boleto e cartão).
 * O cartão é digitado na página do Asaas: o EasyCARe NUNCA recebe nem guarda dados de cartão.
 * Ativação: ASAAS_API_KEY, ASAAS_BASE_URL (sandbox/produção) e ASAAS_WEBHOOK_TOKEN.
 * Docs: https://docs.asaas.com/reference/criar-nova-assinatura
 */
export class PaymentsNotConfiguredError extends Error {
  constructor() { super("Pagamentos não configurados (ASAAS_API_KEY / ASAAS_WEBHOOK_TOKEN)."); }
}

export class AsaasError extends Error {
  constructor(readonly status: number, readonly detail: string) { super(`Asaas ${status}: ${detail}`); }
}

async function asaas<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!integrations.payments) throw new PaymentsNotConfiguredError();
  const res = await fetch(`${serverEnv.asaasBaseUrl}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "User-Agent": "EasyCARe", access_token: serverEnv.asaasApiKey!, ...(init.headers ?? {}) },
    cache: "no-store", signal: AbortSignal.timeout(20_000),
  });
  const body: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errors = (body as { errors?: { description?: string }[] }).errors;
    throw new AsaasError(res.status, errors?.map((e) => e.description).join("; ") ?? "erro desconhecido");
  }
  return body as T;
}

export async function createCustomer(input: { name: string; email: string; cpfCnpj: string; externalReference: string }) {
  return asaas<{ id: string }>("/customers", { method: "POST", body: JSON.stringify(input) });
}

export async function createSubscription(input: { customer: string; value: number; cycle: "MONTHLY" | "YEARLY"; nextDueDate: string; description: string; externalReference: string }) {
  return asaas<{ id: string; status: string }>("/subscriptions", { method: "POST", body: JSON.stringify({ ...input, billingType: "UNDEFINED" }) });
}

/**
 * A falha não diz se o pedido foi aceito: tempo esgotado, conexão perdida ou erro do lado do Asaas.
 * Uma recusa clara (4xx) garante que nada foi criado.
 */
export function maybeCreated(e: unknown): boolean {
  return !(e instanceof PaymentsNotConfiguredError) && !(e instanceof AsaasError && e.status < 500 && e.status !== 408);
}

/** Assinaturas vivas criadas com esta referência. Docs: https://docs.asaas.com/reference/listar-assinaturas */
export async function findSubscriptions(externalReference: string): Promise<string[]> {
  const list = await asaas<{ data?: { id: string; deleted?: boolean; externalReference?: string | null }[] }>(`/subscriptions?externalReference=${encodeURIComponent(externalReference)}`);
  if (!Array.isArray(list.data)) throw new Error("O Asaas não devolveu a lista de assinaturas.");
  return list.data.filter((s) => !s.deleted && s.externalReference === externalReference).map((s) => s.id);
}

export async function firstPaymentUrl(subscriptionId: string): Promise<string | null> {
  const list = await asaas<{ data: { invoiceUrl?: string; status: string }[] }>(`/subscriptions/${encodeURIComponent(subscriptionId)}/payments`);
  return list.data.find((p) => p.status === "PENDING")?.invoiceUrl ?? list.data[0]?.invoiceUrl ?? null;
}

/**
 * Encerra a recorrência. O Asaas remove junto as cobranças pendentes e vencidas.
 * Só retorna com a confirmação do gateway; 404 quer dizer que já não existe lá,
 * o que torna seguro repetir depois de uma falha.
 * Docs: https://docs.asaas.com/reference/remover-assinatura
 */
export async function cancelSubscription(subscriptionId: string): Promise<void> {
  try {
    const r = await asaas<{ deleted?: boolean }>(`/subscriptions/${encodeURIComponent(subscriptionId)}`, { method: "DELETE" });
    if (r.deleted === false) throw new Error("O Asaas não confirmou o cancelamento.");
  } catch (e) {
    if (e instanceof AsaasError && e.status === 404) return;
    throw e;
  }
}

/**
 * Devolve o valor total de uma cobrança paga por cartão (confirmada ou recebida) ou Pix (recebida).
 * As tarifas não voltam. Sem saldo na conta Asaas, o Pix responde 400.
 * Aceito não quer dizer devolvido: a confirmação vem no aviso PAYMENT_REFUNDED.
 * Docs: https://docs.asaas.com/reference/estornar-cobranca
 */
export async function refundPayment(paymentId: string, input: { value: number; description: string }): Promise<void> {
  await asaas<unknown>(`/payments/${encodeURIComponent(paymentId)}/refund`, { method: "POST", body: JSON.stringify(input) });
}

/**
 * Boleto: o Asaas só abre o pedido e devolve um link, no qual quem pagou informa a conta e envia os documentos.
 * Docs: https://docs.asaas.com/reference/estornar-boleto
 */
export async function refundBankSlip(paymentId: string): Promise<string | null> {
  const r = await asaas<{ requestUrl?: unknown }>(`/payments/${encodeURIComponent(paymentId)}/bankSlip/refund`, { method: "POST" });
  return typeof r.requestUrl === "string" && r.requestUrl.startsWith("https://") ? r.requestUrl : null;
}

export interface GatewayPayment { status: string; refunds: { status: string; value: number }[] }
/** Situação da cobrança e das devoluções dela. Docs: https://docs.asaas.com/docs/estornos */
export async function getPayment(paymentId: string): Promise<GatewayPayment> {
  const p = await asaas<{ status?: unknown; refunds?: { status?: unknown; value?: unknown }[] | null }>(`/payments/${encodeURIComponent(paymentId)}`);
  if (typeof p.status !== "string") throw new Error("O Asaas não devolveu a situação da cobrança.");
  return { status: p.status, refunds: (p.refunds ?? []).map((r) => ({ status: String(r.status), value: Number(r.value) || 0 })) };
}

/** Valida o cabeçalho asaas-access-token em tempo constante. */
export function verifyWebhookToken(received: string | null): boolean {
  const expected = serverEnv.asaasWebhookToken;
  if (!expected || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
