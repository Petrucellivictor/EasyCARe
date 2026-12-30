import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUsers, orgDecisionMakers, workshopStaff } from "@/lib/notifications/inapp";
import { CHAT_COLUMNS, CHAT_PAGE, chatHref, messagePreview, type ChatMessage, type ChatSide, type InboxRow } from "@/lib/chat";
import { workshopFileLinks } from "@/lib/workshop-files";

/** Últimas mensagens (ou as anteriores a `before`), já com o endereço das miniaturas. RLS decide o acesso. */
export async function loadMessages(supabase: SupabaseClient, conversationId: string, before?: string): Promise<ChatMessage[]> {
  let q = supabase.from("chat_messages").select(CHAT_COLUMNS).eq("conversation_id", conversationId)
    .order("created_at", { ascending: false }).limit(CHAT_PAGE);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return signThumbs(supabase, ((data ?? []) as unknown as ChatMessage[]).reverse());
}

export async function signThumbs(supabase: SupabaseClient, list: ChatMessage[]): Promise<ChatMessage[]> {
  const urls = await workshopFileLinks(supabase, list.filter((m) => m.kind === "image").map((m) => m.attachment_path));
  return list.map((m) => (m.attachment_path && urls.has(m.attachment_path) ? { ...m, url: urls.get(m.attachment_path) } : m));
}

export async function loadInbox(supabase: SupabaseClient, side: ChatSide, scope: string): Promise<InboxRow[]> {
  const { data, error } = await supabase.rpc("chat_inbox", { p_side: side, p_scope: scope });
  if (error) throw new Error(error.message);
  return (data ?? []) as InboxRow[];
}

export async function loadSenderNames(supabase: SupabaseClient, conversationId: string): Promise<Record<string, string>> {
  const { data } = await supabase.rpc("chat_sender_names", { p_conv: conversationId });
  return Object.fromEntries(((data ?? []) as { user_id: string; first_name: string }[]).filter((r) => r.first_name).map((r) => [r.user_id, r.first_name]));
}

interface ConvTarget { id: string; org_id: string; workshop_id: string; vehicle_id: string; workshops: { name: string } | null }

/**
 * Avisa o outro lado. Um alerta por conversa enquanto ele não for lido:
 * dez mensagens seguidas não viram dez alertas.
 * Chamar só depois que o banco aceitou a mensagem.
 */
export async function notifyChat(conv: ConvTarget, from: ChatSide, senderId: string, message: Pick<ChatMessage, "kind" | "body">) {
  const to: ChatSide = from === "workshop" ? "customer" : "workshop";
  const link = chatHref(to, conv.id);
  const ids = (to === "customer" ? await orgDecisionMakers(conv.org_id) : await workshopStaff(conv.workshop_id)).filter((id) => id !== senderId);
  if (!ids.length) return;
  const { data } = await createAdminClient().from("notifications").select("user_id").eq("kind", "chat").eq("link", link).is("read_at", null).in("user_id", ids);
  const waiting = new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id));
  await notifyUsers(ids.filter((id) => !waiting.has(id)), {
    kind: "chat", link,
    title: to === "customer" ? `Nova mensagem de ${conv.workshops?.name ?? "sua oficina"}` : "Nova mensagem de cliente",
    body: messagePreview(message).slice(0, 140) || "Abra a conversa para ver.",
    orgId: to === "customer" ? conv.org_id : null, vehicleId: to === "customer" ? conv.vehicle_id : null,
  });
}
