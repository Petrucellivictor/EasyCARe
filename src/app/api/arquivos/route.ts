import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { BUCKET } from "@/lib/vehicles";

/**
 * Download de documentos privados: gera uma URL assinada de 60 segundos.
 * O acesso é decidido pelas políticas RLS do Storage (dono/oficina autorizada).
 */
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("path");
  if (!path || path.includes("..")) return NextResponse.json({ error: "Caminho inválido" }, { status: 400 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/entrar", request.url));
  const download = request.nextUrl.searchParams.get("download") === "1";
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60, download ? { download: true } : undefined);
  if (error || !data) return NextResponse.json({ error: "Arquivo não encontrado ou sem permissão" }, { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
