import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireWorkshop } from "@/lib/workshop";
import { ConversationsView } from "@/components/chat/ConversationsView";

export const metadata: Metadata = { title: "Conversa com cliente" };

export default async function WorkshopConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const w = await requireWorkshop();
  const { data } = await w.supabase.from("chat_conversations").select("workshop_id").eq("id", id).maybeSingle();
  if (!data || !w.workshops.some((m) => m.workshop_id === data.workshop_id)) notFound();
  return <ConversationsView supabase={w.supabase} side="workshop" scope={data.workshop_id as string} userId={w.user.id} activeId={id} />;
}
