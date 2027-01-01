import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Card, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { ADMIN_AUDIT_ACTIONS, ADMIN_AUDIT_ENTITIES, describeAdminAudit } from "@/lib/admin-audit";
import { formatDateTime, plural } from "@/lib/format";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Auditoria" };
const PAGE = 50;
type Log = { id: number; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; org_id: string | null; metadata: Record<string, unknown>; created_at: string };

export default async function AdminAudit({ searchParams }: { searchParams: Promise<{ acao?: string; entidade?: string; de?: string; ate?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await requireStaff(["admin"]);
  const page = Math.max(1, Number(sp.p) || 1);
  const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  let q = ctx.supabase.from("audit_logs").select("id, actor_id, action, entity_type, entity_id, org_id, metadata, created_at", { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.acao?.trim()) q = q.eq("action", sp.acao.trim());
  if (sp.entidade?.trim()) q = q.eq("entity_type", sp.entidade.trim());
  if (date(sp.de)) q = q.gte("created_at", `${date(sp.de)}T00:00:00-03:00`);
  if (date(sp.ate)) q = q.lte("created_at", `${date(sp.ate)}T23:59:59-03:00`);
  const { data, count } = await q;
  const logs = (data ?? []) as Log[];
  const names = new Map<string, string>();
  const ids = [...new Set(logs.map((l) => l.actor_id).filter((x): x is string => !!x))];
  if (ids.length) {
    const { data: profs } = await createAdminClient().from("profiles").select("id, full_name").in("id", ids); // após checagem de papel admin
    for (const p of (profs ?? []) as { id: string; full_name: string | null }[]) names.set(p.id, p.full_name ?? "Sem nome");
  }
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const qs = (n: number) => `/admin/auditoria?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([k, v]) => k !== "p" && v)), p: String(n) } as Record<string, string>)}`;

  return (
    <>
      <PageHeader title="Auditoria" description="Registro permanente de ações sensíveis: mudanças de plano, papéis, oficinas, catálogo, moderação e acesso. Não pode ser editado nem apagado." />
      <form className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_170px_170px_auto] lg:items-end" role="search">
        <div><label htmlFor="acao" className="mb-1.5 block text-sm font-semibold">Ação</label><Select id="acao" name="acao" defaultValue={sp.acao ?? ""}><option value="">Todas</option>{Object.entries(ADMIN_AUDIT_ACTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
        <div><label htmlFor="entidade" className="mb-1.5 block text-sm font-semibold">Assunto</label><Select id="entidade" name="entidade" defaultValue={sp.entidade ?? ""}><option value="">Todos</option>{Object.entries(ADMIN_AUDIT_ENTITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
        <div><label htmlFor="de" className="mb-1.5 block text-sm font-semibold">De</label><Input id="de" name="de" type="date" defaultValue={date(sp.de) ?? ""} /></div>
        <div><label htmlFor="ate" className="mb-1.5 block text-sm font-semibold">Até</label><Input id="ate" name="ate" type="date" defaultValue={date(sp.ate) ?? ""} /></div>
        <button className={buttonClass("secondary")}>Filtrar</button>
      </form>
      {logs.length === 0 ? <EmptyState title="Nenhum registro para este filtro" /> : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-200">
            {logs.map((l) => (
              <li key={l.id} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[170px_minmax(0,1fr)]">
                <span className="num text-slate-500">{formatDateTime(l.created_at)}</span>
                <div className="min-w-0">
                  <div className="font-semibold">{describeAdminAudit(l)}</div>
                  <div className="text-xs text-slate-500">{l.actor_id ? names.get(l.actor_id) ?? "Usuário removido" : "Sistema"}</div>
                  <details className="mt-1"><summary className="inline-flex min-h-8 cursor-pointer items-center text-xs font-semibold text-brand-700">Detalhes técnicos</summary>
                      <p className="num text-xs break-all text-slate-500">{l.action} · {l.entity_type}{l.entity_id && ` · ${l.entity_id}`}</p>
                      {Object.keys(l.metadata ?? {}).length > 0 && <pre className="num mt-1 overflow-x-auto rounded-[10px] bg-slate-50 p-3 text-xs">{JSON.stringify(l.metadata, null, 2)}</pre>}</details>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
            <span><span className="num">{count ?? 0}</span> {plural(count ?? 0, "registro", "registros")}</span>
            <span className="flex items-center gap-2">{page > 1 && <Link href={qs(page - 1)} className={buttonClass("ghost")}>Anterior</Link>}<span className="num">{page}/{pages}</span>{page < pages && <Link href={qs(page + 1)} className={buttonClass("ghost")}>Próxima</Link>}</span>
          </div>
        </Card>
      )}
    </>
  );
}
