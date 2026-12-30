import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { isPushEndpoint } from "@/lib/notifications/push-hosts";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ endpoint: z.url().max(1000).refine(isPushEndpoint), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;
  const supabase = await createClient();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Inscrição inválida" }, { status: 400 });
  const { error } = await supabase.from("push_subscriptions").upsert({
    user_id: auth.user.id, endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth,
    user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
  }, { onConflict: "endpoint" });
  if (error) return NextResponse.json({ error: "Falha ao salvar" }, { status: 500 });
  await supabase.from("notification_preferences").update({ push: true }).eq("user_id", auth.user.id);
  return NextResponse.json({ ok: true });
}
