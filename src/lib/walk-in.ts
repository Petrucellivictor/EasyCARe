import { z } from "zod";
import { formatBRL, itemTotalCents } from "@/lib/format";
import { paymentSummary } from "@/lib/order-payments";
import type { ServiceOrderItem } from "@/lib/types";

/** Onde a resposta ao orçamento foi dada. `workshop`: a oficina registrou o que o cliente disse. */
export type QuoteChannel = "app" | "link" | "workshop";
export function answerOrigin(a: { channel: QuoteChannel; signer_name: string | null }): string {
  if (a.channel === "link") return `pelo link${a.signer_name ? `, por ${a.signer_name}` : ""}`;
  return a.channel === "workshop" ? "registrado pela oficina" : "pelo app";
}

export const ORDER_FILE_KINDS = ["before", "during", "after", "invoice", "report", "other"] as const;
export type OrderFileKind = (typeof ORDER_FILE_KINDS)[number];
export const ORDER_FILE_LABEL: Record<OrderFileKind, string> = {
  before: "Antes do serviço", during: "Durante o serviço", after: "Depois do serviço", invoice: "Nota fiscal", report: "Laudo ou relatório", other: "Outro",
};

/** Telefone no formato do wa.me. Sem código de país, vale o do Brasil. Nulo quando não dá para ligar o número a uma pessoa. */
export function whatsappNumber(phone: string | null): string | null {
  const raw = (phone ?? "").trim();
  const d = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return d.length >= 8 && d.length <= 15 ? d : null;
  if (/^[1-9]\d{9,10}$/.test(d)) return `55${d}`;
  return /^55[1-9]\d{9,10}$/.test(d) ? d : null;
}

/** Abre o WhatsApp da própria pessoa com o texto pronto. Nada é enviado pelo EasyCARe. */
export function whatsappHref(phone: string | null, text: string): string {
  return `https://wa.me/${whatsappNumber(phone) ?? ""}?text=${encodeURIComponent(text)}`;
}

export function orderMessage(o: { workshop: string; number: number; customer: string | null; url: string; pending: Pick<ServiceOrderItem, "quantity" | "unit_price_cents">[] }): string {
  const total = o.pending.reduce((t, i) => t + itemTotalCents(i), 0);
  const first = o.customer?.trim().split(/\s+/)[0];
  return `Olá${first ? `, ${first}` : ""}! Aqui é da ${o.workshop}. ${o.pending.length ? `O orçamento da OS ${o.number} está pronto (${formatBRL(total)} para aprovar). Veja os itens e responda` : `Acompanhe a OS ${o.number}`} por este link: ${o.url}`;
}

const item = z.object({
  id: z.uuid(), kind: z.enum(["part", "labor"]), description: z.string(), part_brand: z.string().nullable(), part_reference: z.string().nullable(),
  quantity: z.coerce.number(), unit_price_cents: z.number(), is_additional: z.boolean(), approval_status: z.enum(["pending", "approved", "rejected"]),
  /** Sistema do veículo, quando o item está ligado ao catálogo. */
  system: z.string().nullish().transform((s) => s ?? null),
}).transform((i): ServiceOrderItem & { system: string | null } => ({ ...i, service_order_id: "", catalog_id: null, requested_service_id: null, requested_catalog_id: null, approved_at: null, created_at: "" }));

const openOrder = z.object({
  status: z.literal("ok"),
  /** Quem abriu trabalha na oficina: vê o que o cliente vê, mas não responde. */
  staff: z.boolean(),
  workshop: z.object({ name: z.string(), phone: z.string().nullable(), suspended: z.boolean() }),
  order: z.object({
    number: z.number(), created_at: z.string(), estimated_completion: z.string().nullable(), requested_services: z.string().nullable(), diagnosis: z.string().nullable(),
    recommended_services: z.string().nullable(), discount_cents: z.number(),
    status: z.enum(["scheduled", "awaiting_dropoff", "received", "diagnosing", "awaiting_approval", "awaiting_parts", "in_service", "testing", "completed", "ready_for_pickup", "delivered", "canceled"]),
  }),
  vehicle: z.object({
    vehicle_type: z.enum(["car", "motorcycle", "pickup", "van", "truck", "bus", "jetski", "boat", "other"]),
    make_name: z.string(), model_name: z.string(), model_year: z.number().nullable(), plate: z.string().nullable(), electric: z.boolean().default(false),
  }),
  /** Pedido para levar o veículo para a própria conta, de quem está vendo. `busy`: outra conta já pediu. Ausente: o banco ainda não tem o pedido, e o cartão não aparece. */
  claim: z.enum(["none", "pending", "refused", "busy"]).optional(),
  /** Ausente: o banco ainda não tem o resumo. Nulo: a oficina não registrou pagamento. */
  payment: paymentSummary.nullish(),
  quote: z.string(),
  items: z.array(item),
  answers: z.array(z.object({ decision: z.enum(["approved_all", "approved_partial", "rejected", "clarification_requested"]), note: z.string().nullable(), channel: z.enum(["app", "link", "workshop"]), decided_at: z.string(), signer_name: z.string().nullable() })),
  warranties: z.array(z.object({ part_name: z.string(), warranty_until: z.string().nullable(), km_limit: z.number().nullable() })),
  files: z.array(z.object({ id: z.uuid(), kind: z.enum(ORDER_FILE_KINDS), name: z.string(), mime_type: z.string(), note: z.string().nullable() })),
});
const closedOrder = z.object({ status: z.enum(["not_found", "revoked", "expired"]) });
/** O veículo já está na conta de quem abriu o link. */
const claimedOrder = z.object({ status: z.literal("claimed"), order_id: z.uuid() });
export type PublicOrder = z.infer<typeof openOrder>;

/** Valida o JSON de `order_by_link`. Formato inesperado é falha nossa, não link inválido: lança erro. */
export function parsePublicOrder(data: unknown): PublicOrder | z.infer<typeof closedOrder> | z.infer<typeof claimedOrder> {
  const closed = z.union([closedOrder, claimedOrder]).safeParse(data);
  return closed.success ? closed.data : openOrder.parse(data);
}

export const LINK_TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

/** Enquanto a pessoa entra ou cria a conta, o link espera neste cookie: assim ele não vai no endereço de login nem no e-mail de confirmação. */
export const CLAIM_COOKIE = "ec_os";
/** Apagar exige o mesmo caminho usado ao gravar. */
export const CLAIM_COOKIE_KEY = { name: CLAIM_COOKIE, path: "/" } as const;
export const CLAIM_RETURN = "/os/voltar";
