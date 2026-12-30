import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { safeEmailNext } from "@/lib/redirects";
import { createClient } from "@/lib/supabase/server";

const otpType = z.enum(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

/** Confirmação de e-mail, recuperação de senha e magic links (PKCE ou token_hash). */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const tokenHash = url.searchParams.get("token_hash");
  const type = otpType.safeParse(url.searchParams.get("type"));
  const code = url.searchParams.get("code");
  const next = safeEmailNext(url.searchParams.get("next"), type.data === "recovery" ? "/redefinir-senha" : "/app");
  const supabase = await createClient();

  let ok = false;
  if (tokenHash && type.success) ok = !(await supabase.auth.verifyOtp({ type: type.data, token_hash: tokenHash })).error;
  else if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;

  return NextResponse.redirect(new URL(ok ? next : "/entrar?erro=link", request.url));
}
