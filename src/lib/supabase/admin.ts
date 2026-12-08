import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseEnv, serverEnv } from "@/lib/env";

/**
 * Cliente com chave secreta (ignora RLS). Uso restrito a jobs agendados,
 * webhooks e ao recálculo de previsões APÓS a checagem de permissão.
 * Nunca importar em componentes cliente.
 */
export function createAdminClient() {
  const { url } = requireSupabaseEnv();
  const secret = serverEnv.supabaseSecretKey;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY não configurada (ver docs/SETUP.md).");
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
