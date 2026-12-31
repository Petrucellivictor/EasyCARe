"use client";
import { createBrowserClient } from "@supabase/ssr";

export function createBrowserSupabase() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    // Percebe em até 20 s que a conexão caiu sem avisar (o padrão leva quase um minuto).
    { realtime: { heartbeatIntervalMs: 10_000 } },
  );
}
