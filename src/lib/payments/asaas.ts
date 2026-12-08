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

async function asaas<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!integrations.payments) throw new PaymentsNotConfiguredError();
  const res = await fetch(`${serverEnv.asaasBaseUrl}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "User-Agent": "EasyCARe", access_token: serverEnv.asaasApiKey!, ...(init.headers ?? {}) },
    cache: "no-store",
  });
  const body: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errors = (body as { errors?: { description?: string }[] }).errors;
    throw new Error(`Asaas ${res.status}: ${errors?.map((e) => e.description).join("; ") ?? "erro desconhecido"}`);
  }
  return body as T;
}

export async function createCustomer(input: { name: string; email: string; cpfCnpj: string; externalReference: string }) {
  return asaas<{ id: string }>("/customers", { method: "POST", body: JSON.stringify(input) });
}

export async function createSubscription(input: { customer: string; value: number; cycle: "MONTHLY" | "YEARLY"; nextDueDate: string; description: string; externalReference: string }) {
  return asaas<{ id: string; status: string }>("/subscriptions", { method: "POST", body: JSON.stringify({ ...input, billingType: "UNDEFINED" }) });
}

export async function firstPaymentUrl(subscriptionId: string): Promise<string | null> {
  const list = await asaas<{ data: { invoiceUrl?: string; status: string }[] }>(`/subscriptions/${subscriptionId}/payments`);
  return list.data.find((p) => p.status === "PENDING")?.invoiceUrl ?? list.data[0]?.invoiceUrl ?? null;
}

export async function cancelSubscription(subscriptionId: string) {
  return asaas<{ deleted: boolean }>(`/subscriptions/${subscriptionId}`, { method: "DELETE" });
}

/** Valida o cabeçalho asaas-access-token em tempo constante. */
export function verifyWebhookToken(received: string | null): boolean {
  const expected = serverEnv.asaasWebhookToken;
  if (!expected || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface AsaasWebhook {
  id: string;
  event: string;
  payment?: {
    id: string; subscription?: string; status: string; value: number; billingType?: string;
    dueDate?: string; paymentDate?: string; confirmedDate?: string; invoiceUrl?: string; externalReference?: string;
  };
}

export const ASAAS_STATUS: Record<string, "pending" | "confirmed" | "received" | "overdue" | "refunded" | "canceled"> = {
  PENDING: "pending", CONFIRMED: "confirmed", RECEIVED: "received", RECEIVED_IN_CASH: "received",
  OVERDUE: "overdue", REFUNDED: "refunded", REFUND_REQUESTED: "refunded", DELETED: "canceled",
};
