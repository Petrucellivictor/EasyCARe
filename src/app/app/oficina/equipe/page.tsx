import type { Metadata } from "next";
import { requireWorkshop } from "@/lib/workshop";
import { Card, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { WORKSHOP_ROLE_LABEL } from "@/lib/labels";
import type { WorkshopRole } from "@/lib/types";
import { addEmployee, setEmployee } from "../actions";

export const metadata: Metadata = { title: "Equipe da oficina" };
const ROLES = ["manager", "mechanic", "attendant"] as const;

export default async function TeamPage() {
  const w = await requireWorkshop();
  const { data, error } = await w.supabase.rpc("workshop_team", { p_ws: w.workshop.id });
  const team = (data ?? []) as { user_id: string; full_name: string | null; email: string; role: WorkshopRole; is_active: boolean }[];
  const isOwner = w.wsRole === "owner";
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Equipe" description="Cada pessoa usa a própria conta EasyCARe. Gerentes editam serviços e dados; mecânicos e atendentes operam agenda e OS." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          {error ? <Notice tone="error">Não foi possível carregar a equipe.</Notice> : (
            <ul className="divide-y divide-slate-200">
              {team.map((t) => (
                <li key={t.user_id} className={`flex flex-wrap items-center gap-3 py-3 ${t.is_active ? "" : "opacity-60"}`}>
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{t.full_name ?? "Sem nome"}{!t.is_active && " (inativo)"}</div><div className="truncate text-xs text-slate-500">{t.email}</div></div>
                  {isOwner && t.role !== "owner" ? (
                    <form action={setEmployee} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="user_id" value={t.user_id} />
                      <label className="sr-only" htmlFor={`r-${t.user_id}`}>Função</label>
                      <Select id={`r-${t.user_id}`} name="role" defaultValue={t.role} className="w-36">{ROLES.map((r) => <option key={r} value={r}>{WORKSHOP_ROLE_LABEL[r]}</option>)}</Select>
                      <button className={buttonClass("secondary")}>Salvar</button>
                      <button name="active" value={t.is_active ? "0" : "1"} className={buttonClass(t.is_active ? "danger" : "ghost")}>{t.is_active ? "Desativar" : "Reativar"}</button>
                    </form>
                  ) : <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">{WORKSHOP_ROLE_LABEL[t.role]}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {isOwner && (
          <Card className="h-fit p-5">
            <h2 className="mb-1 font-semibold">Adicionar pessoa</h2>
            <p className="mb-3 text-sm text-slate-600">A pessoa precisa ter uma conta no EasyCARe com este e-mail.</p>
            <ActionForm action={addEmployee} submitLabel="Adicionar">
              <Field label="E-mail" htmlFor="email" required><Input id="email" name="email" type="email" required /></Field>
              <Field label="Função" htmlFor="role"><Select id="role" name="role" defaultValue="mechanic">{ROLES.map((r) => <option key={r} value={r}>{WORKSHOP_ROLE_LABEL[r]}</option>)}</Select></Field>
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}
