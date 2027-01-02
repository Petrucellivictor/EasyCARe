"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { reach } from "@/lib/online";
import { createBrowserSupabase } from "@/lib/supabase/browser";

const EVERY_MS = 45_000;
const RETRY_MS = 6000;

/**
 * Atualiza a lista de conversas quando chega mensagem (RLS filtra) e, por garantia, a cada 45 s. Sem internet, espera
 * e atualiza quando ela volta. `quiet`: a conversa aberta já mostra o aviso.
 */
export function InboxLive({ quiet = false }: { quiet?: boolean }) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const supabase = createBrowserSupabase();
    let alive = true;
    let busy = false;
    let again = false;
    let drops = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const plan = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void run(), ms); };
    const run = async () => {
      if (busy) { again = true; return; }
      if (document.visibilityState !== "visible") return; // ao voltar para a aba, atualiza
      busy = true;
      const before = drops;
      const answer = await reach();
      const state = drops === before ? answer : "offline"; // caiu enquanto a resposta chegava
      busy = false;
      if (!alive) return;
      setOffline(state === "offline");
      if (state === "ok") router.refresh();
      const next = again ? 500 : state === "offline" ? RETRY_MS : EVERY_MS;
      again = false;
      plan(next);
    };
    const soon = () => plan(500);
    const lost = () => { drops++; setOffline(true); plan(RETRY_MS); };
    const shown = () => { if (document.visibilityState === "visible") soon(); };
    const channel = supabase.channel(`caixa:${crypto.randomUUID()}`).on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, soon);
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      channel.subscribe();
    });
    plan(EVERY_MS);
    window.addEventListener("online", soon);
    window.addEventListener("offline", lost);
    document.addEventListener("visibilitychange", shown);
    return () => {
      alive = false; clearTimeout(timer);
      window.removeEventListener("online", soon); window.removeEventListener("offline", lost); document.removeEventListener("visibilitychange", shown);
      void supabase.removeChannel(channel);
    };
  }, [router]);
  return (
    <div role="status">
      {offline && !quiet && <p className="mb-4 flex items-center gap-2 rounded-[10px] bg-slate-100 px-4 py-3 text-sm text-slate-700"><WifiOff className="size-4 shrink-0" aria-hidden /> Sem internet. A lista atualiza quando a conexão voltar.</p>}
    </div>
  );
}
