import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Users } from "lucide-react";
import { getContext } from "@/lib/auth";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { ROLE_LABEL } from "@/lib/labels";
import { formatDate, plural } from "@/lib/format";
import type { OrgRole } from "@/lib/types";
import { changeMemberRole, createOrg, inviteMember, leaveOrg, removeMember, renameOrg, revokeInvite, switchOrg } from "./actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Conta e membros" };

const KIND_LABEL = { personal: "Pessoal", family: "Família", company: "Empresa / frota" } as const;
const ROLE_HELP: Record<Exclude<OrgRole, "owner">, string> = {
  admin: "Gerencia veículos, pessoas e assinatura",
  manager: "Gerencia veículos e aprova orçamentos",
  driver: "Registra km e serviços dos veículos",
  viewer: "Apenas consulta",
};

interface Member { user_id: string; full_name: string | null; email: string | null; role: OrgRole; joined_at: string }
interface Invite { id: string; email: string; role: OrgRole; expires_at: string; created_at: string }

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  const { nova } = single(await searchParams);
  const ctx = await getContext();
  const isAdmin = ctx.role === "owner" || ctx.role === "admin";
  const [{ data: members, error: membersError }, { data: invites }] = await Promise.all([
    ctx.supabase.rpc("org_member_directory", { p_org: ctx.org.id }),
    isAdmin
      ? ctx.supabase.from("organization_invitations").select("id, email, role, expires_at, created_at").eq("org_id", ctx.org.id).is("accepted_at", null).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as Invite[] }),
  ]);
  const memberList = (members ?? []) as Member[];
  const inviteList = (invites ?? []) as Invite[];
  const maxMembers = ctx.plan?.max_members ?? null;
  const used = memberList.length + inviteList.filter((i) => new Date(i.expires_at) > new Date()).length;
  const full = maxMembers != null && used >= maxMembers;

  return (
    <>
      <PageHeader eyebrow="Conta" title="Conta e membros"
        description="Compartilhe veículos com a família ou com a equipe da frota. Cada pessoa tem um papel que limita o que pode fazer." />
      {nova && <div className="mb-5"><Notice tone="success">Conta criada e selecionada. Ela começa no plano Gratuito.</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-bold"><Users className="size-5 text-brand-700" aria-hidden /> Pessoas em {ctx.org.name}</h2>
              <span className="num text-sm text-slate-600">{used}{maxMembers != null ? ` de ${maxMembers}` : ""} no plano {ctx.plan?.name}</span>
            </div>
            {membersError ? <Notice tone="error">Não foi possível carregar os membros.</Notice> : (
              <ul className="divide-y divide-slate-200">
                {memberList.map((m) => (
                  <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{m.full_name ?? "Sem nome"} {m.user_id === ctx.user.id && <span className="text-[13px] text-slate-500">(você)</span>}</div>
                      <div className="truncate text-[13px] text-slate-500">{m.email ?? ""} · desde {formatDate(m.joined_at)}</div>
                    </div>
                    {isAdmin && m.role !== "owner" && m.user_id !== ctx.user.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <ActionForm action={changeMemberRole} submitLabel="Salvar" variant="secondary" className="flex flex-wrap items-center gap-2 space-y-0!">
                          <input type="hidden" name="user_id" value={m.user_id} />
                          <label className="sr-only" htmlFor={`role-${m.user_id}`}>Papel</label>
                          <Select id={`role-${m.user_id}`} name="role" defaultValue={m.role} className="w-40">
                            {(Object.keys(ROLE_HELP) as (keyof typeof ROLE_HELP)[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                          </Select>
                        </ActionForm>
                        <ConfirmForm action={removeMember} fields={{ user_id: m.user_id }} variant="danger" label="Remover" confirm="Remover pessoa"
                          ariaLabel={`Remover ${m.full_name ?? m.email ?? "pessoa"}`} question={`${m.full_name ?? m.email ?? "Esta pessoa"} perde o acesso agora. Para voltar, só com outro convite.`} />
                      </div>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[13px] font-medium text-slate-700">{ROLE_LABEL[m.role]}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {inviteList.length > 0 && (
              <>
                <h3 className="mt-5 mb-2 text-sm font-medium">Convites pendentes</h3>
                <ul className="divide-y divide-slate-200 text-sm">
                  {inviteList.map((i) => {
                    const expired = new Date(i.expires_at) <= new Date();
                    return (
                      <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{i.email}</div>
                          <div className="text-[13px] text-slate-500">{ROLE_LABEL[i.role]} · {expired ? "expirado" : `vale até ${formatDate(i.expires_at)}`}</div>
                        </div>
                        <ConfirmForm action={revokeInvite} fields={{ id: i.id }} label="Cancelar convite" confirm="Cancelar este convite" question="O link já enviado para de funcionar. Para convidar de novo, será preciso outro link." />
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Card>

          {isAdmin && (
            <Card className="p-5">
              <h2 className="mb-1 font-bold">Convidar pessoa</h2>
              <p className="mb-4 text-sm text-slate-600">A pessoa precisa entrar (ou se cadastrar) com o mesmo e-mail convidado.</p>
              {full ? (
                <Notice tone="warn">O plano {ctx.plan?.name} permite até {maxMembers} {plural(maxMembers ?? 0, "pessoa", "pessoas")} nesta conta. Mude de plano em <Link className="underline" href="/app/assinatura">Assinatura</Link> para convidar mais.</Notice>
              ) : (
                <ActionForm action={inviteMember} submitLabel="Criar convite" pendingText="Criando…">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="E-mail" htmlFor="email" required><Input id="email" name="email" type="email" autoComplete="off" required /></Field>
                    <Field label="Papel" htmlFor="role" required>
                      <Select id="role" name="role" defaultValue="driver">
                        {(Object.keys(ROLE_HELP) as (keyof typeof ROLE_HELP)[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]} · {ROLE_HELP[r]}</option>)}
                      </Select>
                    </Field>
                  </div>
                </ActionForm>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-bold"><Building2 className="size-5 text-brand-700" aria-hidden /> Suas contas</h2>
            <ul className="space-y-2">
              {ctx.memberships.map((m) => {
                const active = m.org_id === ctx.org.id;
                return (
                  <li key={m.org_id}>
                    <form action={switchOrg}>
                      <input type="hidden" name="org_id" value={m.org_id} />
                      <button disabled={active} aria-current={active ? "true" : undefined}
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm ring-1 ring-inset ${active ? "bg-brand-50 ring-brand-200" : "ring-slate-200 hover:bg-slate-50"}`}>
                        <span className="min-w-0"><span className="block truncate font-medium">{m.organizations.name}</span>
                          <span className="text-[13px] text-slate-500">{KIND_LABEL[m.organizations.kind]} · {ROLE_LABEL[m.role]}</span></span>
                        <span className="text-[13px] text-brand-700">{active ? "Em uso" : "Usar"}</span>
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
            {ctx.role !== "owner" && (
              <div className="mt-4"><ConfirmForm action={leaveOrg} variant="danger" className="w-full" label={`Sair de ${ctx.org.name}`} confirm="Sair da conta"
                question={`Você perde o acesso aos veículos de ${ctx.org.name}. Para voltar, só com outro convite.`} /></div>
            )}
          </Card>

          {isAdmin && (
            <Card className="p-5">
              <h2 className="mb-3 font-bold">Nome da conta</h2>
              <ActionForm action={renameOrg} submitLabel="Salvar" variant="secondary">
                <Field label="Nome" htmlFor="org_name"><Input id="org_name" name="name" defaultValue={ctx.org.name} required /></Field>
              </ActionForm>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="mb-1 font-bold">Nova conta</h2>
            <p className="mb-3 text-sm text-slate-600">Para separar os veículos da família ou da empresa, cada uma com seu plano.</p>
            <ActionForm action={createOrg} submitLabel="Criar conta" variant="secondary">
              <Field label="Nome" htmlFor="new_org_name" required><Input id="new_org_name" name="name" placeholder="Ex.: Transportes Silva" required /></Field>
              <Field label="Tipo" htmlFor="kind"><Select id="kind" name="kind"><option value="family">Família</option><option value="company">Empresa / frota</option></Select></Field>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
