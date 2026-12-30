import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { loadMessages } from "@/lib/chat-server";

/**
 * Mensagens de uma conversa (últimas, ou anteriores a `antes`), com miniaturas
 * assinadas. Usada ao reconectar, quando o tempo real falha e para ver mais antigas.
 * O RLS devolve lista vazia para quem não participa.
 */
export async function GET(request: NextRequest) {
  const p = z.object({ c: z.uuid(), antes: z.iso.datetime({ offset: true }).optional() })
    .safeParse({ c: request.nextUrl.searchParams.get("c"), antes: request.nextUrl.searchParams.get("antes") ?? undefined });
  if (!p.success) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Sessão encerrada" }, { status: 401 });
  try {
    return NextResponse.json({ messages: await loadMessages(supabase, p.data.c, p.data.antes) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar as mensagens" }, { status: 500 });
  }
}
