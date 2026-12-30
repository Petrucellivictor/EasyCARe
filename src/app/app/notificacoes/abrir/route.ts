import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { safeNext } from "@/lib/redirects";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("id, link").eq("id", id).maybeSingle();
  if (data) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", data.id).is("read_at", null);
  const link = safeNext(data?.link, "/app/notificacoes");
  return NextResponse.redirect(new URL(link, request.url));
}
