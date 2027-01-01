import type { Metadata } from "next";
import { requireWorkshop } from "@/lib/workshop";
import { ConversationsView } from "@/components/chat/ConversationsView";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Conversas da oficina" };

export default async function WorkshopChatPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = single(await searchParams);
  const w = await requireWorkshop();
  return <ConversationsView supabase={w.supabase} side="workshop" scope={w.workshop.id} userId={w.user.id} failed={Boolean(erro)} />;
}
