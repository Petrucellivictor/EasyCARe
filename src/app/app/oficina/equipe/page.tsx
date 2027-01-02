import type { Metadata } from "next";
import { requireWorkshop } from "@/lib/workshop";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { WORKSHOP_ROLE_LABEL } from "@/lib/labels";
import { formatDate, nowMs } from "@/lib/format";
import type { WorkshopRole } from "@/lib/types";
import { inviteEmployee, revokeEmployeeInvite, setEmployee } from "../actions";

export const metadata: Metadata = { title: "Equipe da oficina" };
const ROLES = ["manager", "mechanic", "attendant"] as const;

export default async function TeamPage() {
  const w = await requireWorkshop();
  const { data, error } = await w.supabase.rpc("workshop_team", { p_ws: w.workshop.id });
  const team = (data ?? []) as { user_id: string; full_name: string | null; email: string; role: WorkshopRole; is_active: boolean }[];
  const isOwner = w.wsRole === "owner";
  const { data: inviteRows, error: inviteError } = isOwner
    ? await w.supabase.from("workshop_invitations").select("id, email, role, expires_at").eq("workshop_id", w.workshop.id).is("accepted_at", null).order("created_at", { ascending: false })
    : { data: [], error: null };
  const invites = (inviteRows ?? []) as { id: string; email: string; role: WorkshopRole; expires_at: string }[];
  const now = nowMs();
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Equipe" description="Cada pessoa usa a própria conta EasyCARe. Gerentes editam serviços e dados; mecânicos e atendentes operam agenda e OS." />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="px-5 py-1 sm:px-6">
          {error ? <Notice tone="error">Não foi possível carregar a equipe.</Notice> : (
            <ul className="divide-y divide-slate-200">
              {team.map((t) => (
                <li key={t.user_id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-4`}>
                  <div className="min-w-0 flex-1 basis-56"><div className="truncate font-display text-lg leading-tight font-semibold">{t.full_name ?? "Sem nome"}{!t.is_active && " (inativo)"}</div><div className="truncate text-[15px] text-slate-600">{t.email}</div></div>
                  {isOwner && t.role !== "owner" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <ActionForm action={setEmployee} submitLabel="Salvar" variant="secondary" className="flex flex-wrap items-center gap-2 space-y-0!">
                        <input type="hidden" name="user_id" value={t.user_id} />
                        <label className="sr-only" htmlFor={`r-${t.user_id}`}>Função</label>
                        <Select id={`r-${t.user_id}`} name="role" defaultValue={t.role} className="w-40">{ROLES.map((r) => <option key={r} value={r}>{WORKSHOP_ROLE_LABEL[r]}</option>)}</Select>
                      </ActionForm>
                      <ActionForm action={setEmployee} submitLabel={t.is_active ? "Desativar" : "Reativar"} variant={t.is_active ? "danger" : "secondary"} className="flex flex-wrap items-center gap-2 space-y-0!">
                        <input type="hidden" name="user_id" value={t.user_id} />
                        <input type="hidden" name="active" value={t.is_active ? "0" : "1"} />
                      </ActionForm>
                    </div>
                  ) : <span className="text-[15px] font-medium">{WORKSHOP_ROLE_LABEL[t.role]}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {isOwner && (
          <Card className="p-5 sm:p-6">
            <h2 className="mb-1 text-[22px] font-bold">Convidar pessoa</h2>
            <p className="mb-3 text-[15px] text-slate-600">Ela só entra na equipe depois de aceitar o convite com a própria conta.</p>
            <ActionForm action={inviteEmployee} submitLabel="Enviar convite" pendingText="Enviando…">
              <Field label="E-mail" htmlFor="email" required><Input id="email" name="email" type="email" required /></Field>
              <Field label="Função" htmlFor="role"><Select id="role" name="role" defaultValue="mechanic">{ROLES.map((r) => <option key={r} value={r}>{WORKSHOP_ROLE_LABEL[r]}</option>)}</Select></Field>
            </ActionForm>
            {inviteError && <div className="mt-4"><Notice tone="error">Não foi possível carregar os convites pendentes.</Notice></div>}
            {invites.length > 0 && (
              <div className="mt-5 border-t border-slate-200 pt-4">
                <h3 className="mb-1 text-[17px] font-bold">Convites pendentes</h3>
                <ul className="divide-y divide-slate-200">
                  {invites.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-[15px]">
                      <div className="min-w-0"><div className="truncate font-medium">{i.email}</div>
                        <div className="text-[13px] text-slate-600">{WORKSHOP_ROLE_LABEL[i.role]} · {Date.parse(i.expires_at) > now ? "vale até" : "venceu em"} <span className="num">{formatDate(i.expires_at)}</span></div></div>
                      <ConfirmForm action={revokeEmployeeInvite} fields={{ id: i.id }} variant="danger" label="Cancelar" ariaLabel={`Cancelar convite de ${i.email}`} confirm="Cancelar este convite" question="O link já enviado para de funcionar." />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
