/** Conversa entre cliente e oficina: tipos e regras puras usadas no servidor e no navegador. */
export type ChatSide = "customer" | "workshop";
export type ChatKind = "text" | "image" | "document" | "quote" | "system";

export interface QuoteMeta { service_order_id: string; number: number; items: number; pending: number; total_cents: number; pending_cents: number }
export interface ChatMessage {
  id: string;
  sender_id: string | null;
  sender_side: ChatSide | "system";
  kind: ChatKind;
  body: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  meta: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
  /** URL assinada da miniatura (só imagens). */
  url?: string | null;
  /** Só no navegador, enquanto a mensagem não foi confirmada. */
  local?: "sending" | "failed";
  localError?: string;
}
export const CHAT_COLUMNS = "id, sender_id, sender_side, kind, body, attachment_path, attachment_name, attachment_mime, meta, created_at, read_at";
export const CHAT_PAGE = 60;

export interface InboxRow {
  id: string; workshop_id: string; workshop_name: string; customer_name: string;
  vehicle_id: string; vehicle_type: import("@/lib/types").VehicleType; make_name: string | null; model_name: string | null; model_year: number | null; plate: string | null;
  service_order_id: string | null; so_number: number | null; so_status: import("@/lib/types").ServiceOrderStatus | null;
  appointment_id: string | null; appointment_status: import("@/lib/types").AppointmentStatus | null; appointment_start: string | null;
  last_kind: ChatKind | null; last_body: string | null; last_side: ChatSide | "system" | null; last_at: string; unread: number; is_closed: boolean;
}

/** Junta listas por id. O que veio do servidor vence o provisório; a leitura e a miniatura nunca se perdem. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) {
    const old = map.get(m.id);
    if (!old) { map.set(m.id, m); continue; }
    if (m.local && !old.local) continue;
    map.set(m.id, { ...m, read_at: m.read_at ?? old.read_at, url: m.url ?? old.url });
  }
  return [...map.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
}

export function messagePreview(m: { kind: ChatKind | null; body: string | null }): string {
  if (!m.kind) return "Sem mensagens ainda";
  if (m.kind === "image") return m.body ? `Foto: ${m.body}` : "Foto";
  if (m.kind === "document") return m.body ? `Arquivo: ${m.body}` : "Arquivo";
  return m.body ?? "";
}

export function parseQuoteMeta(meta: Record<string, unknown>): QuoteMeta | null {
  const n = (k: string) => (typeof meta[k] === "number" ? (meta[k] as number) : null);
  const so = typeof meta.service_order_id === "string" ? meta.service_order_id : null;
  const number = n("number"), items = n("items"), total = n("total_cents");
  if (!so || number == null || items == null || total == null) return null;
  return { service_order_id: so, number, items, pending: n("pending") ?? 0, total_cents: total, pending_cents: n("pending_cents") ?? 0 };
}

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const TIME = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
export const chatDay = (iso: string) => DAY.format(new Date(iso));
export const chatTime = (iso: string) => TIME.format(new Date(iso));

export function chatDayLabel(day: string, today: string): string {
  const diff = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Ontem";
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

/** Na lista: hora se for hoje, "ontem" ou a data curta. */
export function inboxWhen(iso: string, now = new Date()): string {
  const day = chatDay(iso);
  const label = chatDayLabel(day, chatDay(now.toISOString()));
  return label === "Hoje" ? chatTime(iso) : label === "Ontem" ? "ontem" : label.slice(0, 5);
}

export function chatHref(side: ChatSide, id: string): string {
  return side === "workshop" ? `/app/oficina/conversas/${id}` : `/app/chat/${id}`;
}
