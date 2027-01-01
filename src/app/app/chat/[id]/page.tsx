import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { ConversationsView } from "@/components/chat/ConversationsView";

export const metadata: Metadata = { title: "Conversa" };

export default async function ChatConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await getContext();
  // Alerta pode levar a uma conversa de outra conta do usuário: usa a conta da conversa.
  const { data } = await ctx.supabase.from("chat_conversations").select("org_id").eq("id", id).maybeSingle();
  const member = ctx.memberships.find((m) => m.org_id === data?.org_id);
  if (!data || !member) notFound();
  return <ConversationsView supabase={ctx.supabase} side="customer" scope={data.org_id as string} userId={ctx.user.id} role={member.role} activeId={id} />;
}
