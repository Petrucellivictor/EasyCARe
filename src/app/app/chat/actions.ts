"use server";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/validation";
import { CHAT_COLUMNS, chatHref, type ChatMessage, type ChatSide } from "@/lib/chat";
import { notifyChat, signThumbs } from "@/lib/chat-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { receiveUploads } from "@/lib/uploads";
import { pickedFiles, uploadWorkshopFile, validateFiles, WORKSHOP_BUCKET } from "@/lib/workshop-files";

type State = { error?: string; ok?: string } | undefined;
const side = z.enum(["customer", "workshop"]);
type Conv = { id: string; org_id: string; workshop_id: string; vehicle_id: string; workshops: { name: string } | null };

async function loadConversation(id: string) {
  const ctx = await getContext();
  const { data } = await ctx.supabase.from("chat_conversations").select("id, org_id, workshop_id, vehicle_id, workshops(name)").eq("id", id).maybeSingle();
  return { ctx, conv: data as unknown as Conv | null };
}

/**
 * Envia texto e, se houver, um arquivo (foto ou PDF). O id nasce no navegador:
 * reenviar a mesma mensagem depois de uma falha de rede não duplica.
 */
export async function sendChatMessage(form: FormData): Promise<{ message?: ChatMessage; error?: string }> {
  const p = z.object({ id: z.uuid(), conversation: z.uuid(), side, body: z.string().trim().max(5000, "A mensagem passou de 5.000 caracteres.") })
    .safeParse({ id: form.get("id"), conversation: form.get("conversation"), side: form.get("side"), body: String(form.get("body") ?? "") });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Mensagem inválida." };
  const { ctx, conv } = await loadConversation(p.data.conversation);
  if (!conv) return { error: "Conversa não encontrada." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const files = pickedFiles(form, "file");
  const invalid = await validateFiles(files, { max: 1 });
  if (invalid) return { error: invalid };
  const file = files[0];
  if (!file && !p.data.body) return { error: "Escreva a mensagem." };

  let path: string | null = null;
  if (file) {
    path = await uploadWorkshopFile(ctx.supabase, "chat", conv.id, file);
    if (!path) { await up.keep(); return { error: "Não foi possível enviar o arquivo. Tente de novo." }; }
  }
  const { data, error } = await ctx.supabase.from("chat_messages").insert({
    id: p.data.id, conversation_id: conv.id, sender_id: ctx.user.id, sender_side: p.data.side,
    kind: file ? (file.type.startsWith("image/") ? "image" : "document") : "text", body: p.data.body || null,
    attachment_path: path, attachment_name: file ? file.name.slice(-160) : null, attachment_mime: file?.type ?? null,
  }).select(CHAT_COLUMNS).single();
  if (error) {
    // Arquivo sem mensagem não fica guardado (o usuário já passou pelo RLS da conversa).
    if (path) await createAdminClient().storage.from(WORKSHOP_BUCKET).remove([path]);
    if (error.code === "23505") {
      const { data: sent } = await ctx.supabase.from("chat_messages").select(CHAT_COLUMNS).eq("id", p.data.id).eq("sender_id", ctx.user.id).maybeSingle();
      if (sent) return { message: (await signThumbs(ctx.supabase, [sent as unknown as ChatMessage]))[0] };
    }
    return { error: dbErrorMessage(error.message) };
  }
  const message = data as unknown as ChatMessage;
  after(() => notifyChat(conv, p.data.side, ctx.user.id, message));
  return { message: (await signThumbs(ctx.supabase, [message]))[0] };
}

/** Marca como lidas as mensagens do outro lado e o alerta desta conversa. */
export async function markChatRead(conversation: string, as: ChatSide): Promise<void> {
  const p = z.object({ conversation: z.uuid(), as: side }).safeParse({ conversation, as });
  if (!p.success) return;
  const ctx = await getContext();
  await ctx.supabase.rpc("mark_chat_read", { p_conv: p.data.conversation, p_side: p.data.as });
  await ctx.supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("user_id", ctx.user.id).eq("kind", "chat").eq("link", chatHref(p.data.as, p.data.conversation)).is("read_at", null);
}

/** Abre a conversa de um agendamento ou de uma OS e leva até ela. */
export async function startConversation(form: FormData) {
  const p = z.object({ so: z.uuid().nullable(), appointment: z.uuid().nullable(), side })
    .safeParse({ so: form.get("so") || null, appointment: form.get("appointment") || null, side: form.get("side") });
  if (!p.success || (!p.data.so && !p.data.appointment)) return;
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("open_conversation", { p_so: p.data.so, p_appointment: p.data.appointment });
  if (error || typeof data !== "string") redirect(p.data.side === "workshop" ? "/app/oficina/conversas?erro=1" : "/app/chat?erro=1");
  redirect(chatHref(p.data.side, data));
}

/** Primeira mensagem de uma OS que ainda não tem conversa. */
export async function sendFirstSoMessage(_: State, form: FormData): Promise<State> {
  const p = z.object({ so: z.uuid(), side, body: z.string().trim().min(1, "Escreva a mensagem.").max(5000) })
    .safeParse({ so: form.get("so"), side: form.get("side"), body: String(form.get("body") ?? "") });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("open_conversation", { p_so: p.data.so, p_appointment: null });
  if (error || typeof data !== "string") return { error: dbErrorMessage(error?.message) };
  const msg = new FormData();
  msg.set("id", crypto.randomUUID()); msg.set("conversation", data); msg.set("side", p.data.side); msg.set("body", p.data.body);
  const sent = await sendChatMessage(msg);
  if (sent.error) return { error: sent.error };
  revalidatePath(p.data.side === "workshop" ? `/app/oficina/os/${p.data.so}` : `/app/agendamentos/os/${p.data.so}`);
  return { ok: "Mensagem enviada." };
}

/** Oficina envia o orçamento da OS como cartão na conversa. */
export async function shareQuote(so: string): Promise<{ message?: ChatMessage; error?: string }> {
  const id = z.uuid().safeParse(so);
  if (!id.success) return { error: "OS inválida." };
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("share_quote", { p_so: id.data });
  if (error || typeof data !== "string") return { error: dbErrorMessage(error?.message) };
  const { data: row } = await ctx.supabase.from("chat_messages").select(`${CHAT_COLUMNS}, conversation_id`).eq("id", data).single();
  const message = row as unknown as (ChatMessage & { conversation_id: string }) | null;
  if (!message) return { error: "Não foi possível carregar o cartão. Atualize a página." };
  const { conv } = await loadConversation(message.conversation_id);
  if (conv) after(() => notifyChat(conv, "workshop", ctx.user.id, message));
  return { message };
}
