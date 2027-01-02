"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { safeNext } from "@/lib/redirects";
import { LEGAL_VERSION } from "@/lib/legal";
import { CLAIM_COOKIE_KEY } from "@/lib/walk-in";

export type AuthState = { error?: string; ok?: string; needsCode?: boolean } | undefined;

const passwordRule = z
  .string()
  .min(10, "A senha precisa ter pelo menos 10 caracteres.")
  .regex(/[A-Za-z]/, "Inclua ao menos uma letra.")
  .regex(/[0-9]/, "Inclua ao menos um número.");

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : env.appUrl;
}

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
  if (m.includes("already registered")) return "Este e-mail já está cadastrado.";
  if (m.includes("weak")) return "Senha muito fraca. Use uma senha mais longa e variada.";
  return "Não foi possível concluir. Tente novamente.";
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z.object({ email: z.email("E-mail inválido."), password: z.string().min(1, "Informe a senha.") })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: translateAuthError(error.message) };
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const next = safeNext(form.get("next"));
  if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect(`/entrar/mfa?next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function verifyMfa(_: AuthState, form: FormData): Promise<AuthState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Informe o código de 6 dígitos do aplicativo autenticador." };
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const list = (factors?.totp ?? []).filter((f) => f.status === "verified");
  if (!list.length) return { error: "Nenhum autenticador verificado encontrado." };
  // A pessoa pode ter mais de um aplicativo: vale o código de qualquer um deles.
  let ok = false;
  for (const f of list) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    if (!error) { ok = true; break; }
    if (error.status === 429) return { error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." };
  }
  if (!ok) return { error: "Código inválido ou expirado." };
  redirect(safeNext(form.get("next")));
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z.object({
    full_name: z.string().trim().min(2, "Informe seu nome.").max(120),
    email: z.email("E-mail inválido."),
    password: passwordRule,
    accept: z.literal("on", { error: "É preciso aceitar os Termos de Uso e a Política de Privacidade." }),
  }).safeParse({ full_name: form.get("full_name"), email: form.get("email"), password: form.get("password"), accept: form.get("accept") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${await origin()}/auth/confirm?next=${encodeURIComponent(safeNext(form.get("next")))}`,
      data: { full_name: parsed.data.full_name, terms_version: LEGAL_VERSION, privacy_version: LEGAL_VERSION },
    },
  });
  if (error) return { error: translateAuthError(error.message) };
  return { ok: "Enviamos um link de confirmação para o seu e-mail. Confirme para acessar sua garagem." };
}

export async function requestPasswordReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = z.email().safeParse(form.get("email"));
  if (!email.success) return { error: "E-mail inválido." };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${await origin()}/auth/confirm?next=/redefinir-senha` });
  // Resposta neutra: não revela se o e-mail existe.
  return { ok: "Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha." };
}

export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const pw = passwordRule.safeParse(form.get("password"));
  if (!pw.success) return { error: pw.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { error: "As senhas não conferem." };
  const supabase = await createClient();
  const nonce = String(form.get("nonce") ?? "").replace(/\s/g, "");
  if (form.has("nonce") && !/^\d{6,10}$/.test(nonce)) return { error: "Digite o código que enviamos por e-mail.", needsCode: true };
  const { error } = await supabase.auth.updateUser({ password: pw.data, ...(nonce ? { nonce } : {}) });
  if (error?.code === "reauthentication_needed") {
    // Sessão com mais de 24 horas: o Supabase exige um código enviado ao e-mail da conta.
    const { error: sendError } = await supabase.auth.reauthenticate();
    if (sendError) return { error: translateAuthError(sendError.message) };
    return { needsCode: true };
  }
  if (error?.code === "reauthentication_not_valid") return { error: "Código inválido ou expirado. Confira o e-mail mais recente.", needsCode: true };
  if (error?.code === "same_password") return { error: "A nova senha precisa ser diferente da atual.", needsCode: Boolean(nonce) };
  if (error?.code === "insufficient_aal") redirect("/entrar/mfa?next=/redefinir-senha");
  if (error) return { error: translateAuthError(error.message), needsCode: Boolean(nonce) };
  redirect("/app?senha=atualizada");
}

export async function signOut(scope: "local" | "global" | "others" = "local") {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope });
  if (scope === "others") return;
  (await cookies()).delete(CLAIM_COOKIE_KEY);
  redirect("/entrar");
}
