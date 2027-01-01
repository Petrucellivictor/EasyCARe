import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { hashToken } from "@/lib/tokens";
import { dbErrorMessage } from "@/lib/validation";
import { Card, Notice, buttonClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/form";
import { WORKSHOP_ROLE_LABEL } from "@/lib/labels";
import { formatDate, nowMs } from "@/lib/format";
import type { WorkshopRole } from "@/lib/types";
import { acceptWorkshopInvite } from "@/app/app/oficina/actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Convite da oficina", robots: { index: false }, referrer: "no-referrer" };

interface Preview { workshop_name: string; role: WorkshopRole; email: string; expires_at: string; accepted: boolean; inviter_name: string | null }
const ERRORS = new Set(["not_found", "used", "expired", "email_mismatch"]);

export default async function WorkshopInvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erro?: string }> }) {
  const [{ token }, { erro }] = await Promise.all([params, searchParams.then(single)]);
  const supabase = await createClient();
  const [{ data, error }, user] = await Promise.all([
    supabase.rpc("workshop_invitation_preview", { p_token_hash: hashToken(token) }).maybeSingle<Preview>(),
    getSessionUser(),
  ]);
  const next = encodeURIComponent(`/convite/oficina/${token}`);
  if (error || !data) {
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <Card className="p-6">
          <h1 className="mb-2 text-xl font-extrabold">{error ? "Não foi possível abrir o convite" : "Convite não encontrado"}</h1>
          <p className="text-sm text-slate-600">{error ? "Recarregue a página em alguns instantes." : "O link pode estar incompleto ou o convite foi cancelado. Peça um novo convite a quem enviou."}</p>
        </Card>
      </main>
    );
  }
  const expired = Date.parse(data.expires_at) <= nowMs();
  const open = !data.accepted && !expired;
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <Card className="p-6">
        <h1 className="mb-2 text-xl font-extrabold">Convite para a equipe da {data.workshop_name}</h1>
        <p className="mb-4 text-sm text-slate-600">{data.inviter_name ?? "O responsável"} convidou <strong>{data.email}</strong> para trabalhar na oficina como <strong>{WORKSHOP_ROLE_LABEL[data.role]}</strong>. Ao aceitar, seu nome e seu e-mail aparecem para a equipe.</p>
        {erro && <div className="mb-4"><Notice tone="error">{ERRORS.has(erro) ? dbErrorMessage(`INVITE_${erro.toUpperCase()}`) : "Não foi possível aceitar o convite. Tente de novo."}</Notice></div>}
        {data.accepted && <Notice tone="info">Este convite já foi aceito. <Link className="underline" href="/app/oficina">Ir para a oficina</Link></Notice>}
        {!data.accepted && expired && <Notice tone="warn">Este convite venceu em {formatDate(data.expires_at)}. Peça um novo convite.</Notice>}
        {open && user && (user.email?.toLowerCase() === data.email
          ? <form action={acceptWorkshopInvite.bind(null, token)}><SubmitButton pendingText="Entrando…" className="w-full">Aceitar convite</SubmitButton></form>
          : <Notice tone="warn">Você entrou como {user.email}. Este convite é para {data.email}: saia e entre com o e-mail convidado.</Notice>)}
        {open && !user && (
          <>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link href={`/entrar?next=${next}`} className={buttonClass("primary", "flex-1")}>Entrar para aceitar</Link>
              <Link href={`/cadastro?next=${next}`} className={buttonClass("secondary", "flex-1")}>Criar conta</Link>
            </div>
            <p className="mt-3 text-xs text-slate-500">Use o e-mail {data.email}. Depois de criar a conta e confirmar o e-mail, abra este link de novo.</p>
          </>
        )}
      </Card>
    </main>
  );
}
