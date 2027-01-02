import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Input, Select } from "@/components/ui/form";
import { PLATFORM_ROLE_LABEL } from "@/lib/labels";
import { formatDate, formatDateTime, nowMs, plural } from "@/lib/format";
import type { PlatformRole } from "@/lib/types";
import { setPlatformRole, setUserAccess } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Usuários" };
const PAGE = 50;
const ROLES = Object.keys(PLATFORM_ROLE_LABEL) as PlatformRole[];
type Row = { id: string; full_name: string | null; email: string; platform_role: PlatformRole; created_at: string; last_sign_in_at: string | null; banned_until: string | null; deleted_at: string | null; is_demo: boolean; org_count: number; total: number };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string; papel?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await requireStaff(["admin", "support"]);
  const isSuper = ctx.profile?.platform_role === "super_admin";
  const role = ROLES.includes(sp.papel as PlatformRole) ? (sp.papel as PlatformRole) : null;
  const page = Math.max(1, Number(sp.p) || 1);
  const { data, error } = await ctx.supabase.rpc("admin_user_directory", { p_search: sp.q?.trim() || null, p_role: role, p_limit: PAGE, p_offset: (page - 1) * PAGE });
  const rows = (data ?? []) as Row[];
  const total = rows[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (n: number) => `/admin/usuarios?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(role ? { papel: role } : {}), p: String(n) })}`;
  const now = nowMs();

  return (
    <>
      <PageHeader title="Usuários e níveis de acesso" description="Busque contas, ajuste o nível de acesso da equipe e bloqueie o login quando necessário. Toda alteração fica na auditoria." />
      <form className="mb-5 flex flex-wrap items-end gap-3" role="search">
        <div className="min-w-56 flex-1"><label htmlFor="q" className="mb-1.5 block text-sm font-semibold">Nome ou e-mail</label><Input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Buscar" /></div>
        <div className="w-56"><label htmlFor="papel" className="mb-1.5 block text-sm font-semibold">Nível</label>
          <Select id="papel" name="papel" defaultValue={role ?? ""}><option value="">Todos</option>{ROLES.map((r) => <option key={r} value={r}>{PLATFORM_ROLE_LABEL[r]}</option>)}</Select></div>
        <button className={buttonClass("secondary", "min-h-12")}>Filtrar</button>
      </form>
      {error && <Notice tone="error">Não foi possível carregar os usuários.</Notice>}
      {error ? null : rows.length === 0 ? <EmptyState title="Nenhum usuário encontrado" description="Ajuste a busca ou o filtro de nível." /> : (
        <Card className="overflow-hidden">
          {/* No celular cada pessoa vira um bloco; a partir de 768 px é tabela. */}
          <div className="md:overflow-x-auto">
            <table className="w-full text-[15px] max-md:block md:min-w-[860px]">
              <thead className="max-md:hidden text-left text-sm text-slate-600"><tr className="border-b border-slate-200">
                <th scope="col" className="px-4 py-3 font-medium">Pessoa</th><th scope="col" className="px-4 py-3 font-medium">Nível</th><th scope="col" className="px-4 py-3 font-medium">Situação</th>
                <th scope="col" className="px-4 py-3 font-medium">Último acesso</th><th scope="col" className="px-4 py-3 font-medium">Contas</th><th scope="col" className="px-4 py-3 font-medium">Ações</th>
              </tr></thead>
              <tbody className="max-md:block divide-y divide-slate-200">
                {rows.map((u) => {
                  const banned = !!u.banned_until && new Date(u.banned_until).getTime() > now;
                  const self = u.id === ctx.user.id;
                  return (
                    <tr key={u.id} className="align-top max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-3 max-md:p-4 transition-colors hover:bg-slate-50">
                      <td className="md:px-4 md:py-3 max-md:col-span-2"><div className="font-semibold">{u.full_name || "Sem nome"} {u.is_demo && <span className="ml-1 rounded bg-accent-500 px-1.5 text-[13px] font-semibold text-brand-950">DEMO</span>}</div>
                        <div className="break-all text-slate-600">{u.email}</div><div className="text-[13px] text-slate-600">desde {formatDate(u.created_at)}</div></td>
                      <td className="md:px-4 md:py-3 max-md:col-span-2">
                        <span className="text-[13px] text-slate-600 md:hidden">Nível</span>
                        {isSuper && !self ? (
                          <ActionForm action={setPlatformRole} submitLabel="Salvar" variant="secondary" className="flex items-start gap-2 space-y-0" submitClassName="shrink-0">
                            <input type="hidden" name="id" value={u.id} />
                            <Select name="role" defaultValue={u.platform_role} aria-label={`Nível de ${u.email}`} className="min-h-11 md:w-44">{ROLES.map((r) => <option key={r} value={r}>{PLATFORM_ROLE_LABEL[r]}</option>)}</Select>
                          </ActionForm>
                        ) : <span className="max-md:block">{PLATFORM_ROLE_LABEL[u.platform_role]}{self && <span className="text-slate-600"> (você)</span>}</span>}
                      </td>
                      <td className="md:px-4 md:py-3"><span className="block text-[13px] text-slate-600 md:hidden">Situação</span>{u.deleted_at ? <span className="text-slate-600">Excluída em {formatDate(u.deleted_at)}</span>
                        : banned ? <span className="font-semibold text-status-overdue-ink">Bloqueado</span> : <span className="text-status-ok-ink">Ativo</span>}</td>
                      <td className="md:px-4 md:py-3"><span className="block text-[13px] text-slate-600 md:hidden">Último acesso</span><span className="num text-slate-600">{u.last_sign_in_at ? formatDateTime(u.last_sign_in_at) : "Nunca"}</span></td>
                      <td className="md:px-4 md:py-3"><span className="block text-[13px] text-slate-600 md:hidden">Contas</span><span className="num">{u.org_count}</span></td>
                      <td className="md:px-4 md:py-3 max-md:empty:hidden">
                        {!self && !u.deleted_at && (
                          <details className="group">
                            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-[15px] whitespace-nowrap link">{banned ? "Liberar acesso" : "Bloquear acesso"}</summary>
                            <div className="mt-2 md:w-72 animate-fade-up rounded-[10px] bg-slate-50 p-3 ring-1 ring-slate-200">
                              <ActionForm action={setUserAccess} submitLabel={banned ? "Liberar" : "Bloquear"} variant={banned ? "primary" : "danger"}>
                                <input type="hidden" name="id" value={u.id} /><input type="hidden" name="block" value={banned ? "0" : "1"} />
                                <label htmlFor={`r-${u.id}`} className="block text-sm font-semibold">Motivo</label>
                                <Input id={`r-${u.id}`} name="reason" required minLength={5} maxLength={500} />
                              </ActionForm>
                            </div>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <span><span className="num">{total}</span> {plural(total, "pessoa", "pessoas")}</span>
            <span className="flex items-center gap-2">
              {page > 1 && <Link href={qs(page - 1)} className={buttonClass("ghost")}>Anterior</Link>}
              <span className="num">{page}/{pages}</span>
              {page < pages && <Link href={qs(page + 1)} className={buttonClass("ghost")}>Próxima</Link>}
            </span>
          </div>
        </Card>
      )}
      {!isSuper && <p className="mt-4 text-sm text-slate-600">Somente o super administrador altera níveis de acesso.</p>}
    </>
  );
}
