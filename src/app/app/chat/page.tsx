import type { Metadata } from "next";
import { getContext } from "@/lib/auth";
import { ConversationsView } from "@/components/chat/ConversationsView";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Conversas" };

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = single(await searchParams);
  const ctx = await getContext();
  return <ConversationsView supabase={ctx.supabase} side="customer" scope={ctx.org.id} userId={ctx.user.id} role={ctx.role} failed={Boolean(erro)} />;
}
