import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSessionAuth } from "@/lib/auth";
import { inviteErrorText } from "@/lib/invites";
import { hashToken } from "@/lib/tokens";
import { Card, Notice, buttonClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/form";
import { ROLE_LABEL } from "@/lib/labels";
import { formatDate } from "@/lib/format";
import type { OrgRole } from "@/lib/types";
import { acceptInvite } from "@/app/app/conta/actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Convite", robots: { index: false } };

interface Preview { org_name: string; role: OrgRole; email: string; expires_at: string; accepted: boolean; inviter_name: string | null }

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erro?: string }> }) {
  const [{ token }, { erro }] = await Promise.all([params, searchParams.then(single)]);
  const supabase = await createClient();
  const [{ data }, auth] = await Promise.all([
    supabase.rpc("invitation_preview", { p_token_hash: hashToken(token) }).maybeSingle(),
    getSessionAuth(),
  ]);
  const user = auth?.user;
  const errorText = inviteErrorText(erro);
  const inv = data as Preview | null;
  const expired = inv ? new Date(inv.expires_at) <= new Date() : false;
  const next = encodeURIComponent(`/convite/${token}`);
  const accept = acceptInvite.bind(null, token);

  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <Card className="p-6">
        {!inv ? (
          <>
            <h1 className="mb-2 text-xl font-extrabold">Convite não encontrado</h1>
            <p className="text-sm text-slate-600">O link pode estar incompleto ou o convite foi cancelado. Peça um novo convite a quem enviou.</p>
          </>
        ) : (
          <>
            <h1 className="mb-2 text-xl font-extrabold">Convite para {inv.org_name}</h1>
            <p className="mb-4 text-sm text-slate-600">
              {inv.inviter_name ?? "Um membro"} convidou <strong>{inv.email}</strong> para participar como <strong>{ROLE_LABEL[inv.role]}</strong>.
            </p>
            {errorText && <div className="mb-4"><Notice tone="error">{errorText}</Notice></div>}
            {inv.accepted ? <Notice tone="info">Este convite já foi aceito. <Link className="underline" href="/app">Ir para o app</Link></Notice>
              : expired ? <Notice tone="warn">Este convite expirou em {formatDate(inv.expires_at)}. Peça um novo convite.</Notice>
              : auth?.needsMfa ? (
                <Link href={`/entrar/mfa?next=${next}`} className={buttonClass("primary", "w-full")}>Confirmar o código do autenticador</Link>
              ) : user ? (
                user.email?.toLowerCase() === inv.email ? (
                  <form action={accept}><SubmitButton pendingText="Entrando…" className="w-full">Aceitar convite</SubmitButton></form>
                ) : (
                  <Notice tone="warn">Você entrou como {user.email}. Este convite é para {inv.email}: saia e entre com o e-mail convidado.</Notice>
                )
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Link href={`/entrar?next=${next}`} className={buttonClass("primary", "flex-1")}>Entrar para aceitar</Link>
                  <Link href={`/cadastro?next=${next}`} className={buttonClass("secondary", "flex-1")}>Criar conta com {inv.email}</Link>
                </div>
              )}
            {!user && !inv.accepted && !expired && <p className="mt-3 text-xs text-slate-500">Depois de criar a conta, confirme o e-mail: o link traz você de volta para este convite.</p>}
          </>
        )}
      </Card>
    </main>
  );
}
