"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

/** Atualiza a lista de conversas quando chega mensagem (RLS filtra) e, por garantia, a cada 45 s. */
export function InboxLive() {
  const router = useRouter();
  useEffect(() => {
    const supabase = createBrowserSupabase();
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (document.visibilityState === "visible") router.refresh(); }, 500);
    };
    const channel = supabase.channel(`caixa:${crypto.randomUUID()}`).on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, refresh);
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      channel.subscribe();
    });
    const slow = setInterval(refresh, 45_000);
    return () => { alive = false; clearTimeout(timer); clearInterval(slow); void supabase.removeChannel(channel); };
  }, [router]);
  return null;
}
