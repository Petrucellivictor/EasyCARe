import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { hashToken } from "@/lib/tokens";
import { LINK_TOKEN } from "@/lib/walk-in";
import { WORKSHOP_BUCKET } from "@/lib/workshop-files";

const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
const missing = () => NextResponse.json({ error: "Arquivo não encontrado ou link encerrado" }, { status: 404, headers: HEADERS });

/** Abre um arquivo liberado ao cliente. O banco confere link, prazo e visibilidade; só então o servidor assina por 60 segundos. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  if (!LINK_TOKEN.test(token) || !z.uuid().safeParse(id).success) return missing();
  const { data: path } = await (await createClient()).rpc("order_link_file", { p_token_hash: hashToken(token), p_file: id });
  if (typeof path !== "string") return missing();
  const { data } = await createAdminClient().storage.from(WORKSHOP_BUCKET).createSignedUrl(path, 60);
  return data ? NextResponse.redirect(data.signedUrl, { headers: HEADERS }) : missing();
}
