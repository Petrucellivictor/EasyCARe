import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { requireSupabaseEnv } from "@/lib/env";

/**
 * Cliente do usuário logado: todas as consultas passam pelo RLS.
 * `keepCookies`: só conferir a sessão não apaga os cookies dela. Em server action, mexer em cookie faz o Next desenhar a
 * página de novo; com a sessão encerrada, isso trocaria o formulário preenchido pela tela de erro.
 */
export async function createClient({ keepCookies = false }: { keepCookies?: boolean } = {}) {
  const cookieStore = await cookies(); // torna a rota dinâmica (por requisição)
  const { url, key } = requireSupabaseEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        if (keepCookies && cookiesToSet.every((c) => !c.value)) return;
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Chamado de um Server Component: o proxy renova a sessão.
        }
      },
    },
  });
}
