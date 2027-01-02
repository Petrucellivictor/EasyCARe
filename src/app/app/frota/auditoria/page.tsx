import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ScrollText } from "lucide-react";
import { getContext } from "@/lib/auth";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { UpgradePanel } from "@/components/fleet/Upgrade";
import { AUDIT_ENTITIES, auditChanges, describeAudit, isAuditEntity, type AuditRow } from "@/lib/fleet/audit";
import { hasFeature } from "@/lib/fleet/features";
import type { OrgRole } from "@/lib/types";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Auditoria da conta" };
const PAGE = 50;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const TZ = "America/Sao_Paulo";
const dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
type Params = { assunto?: string; pessoa?: string; de?: string; ate?: string; antes?: string };

export default async function OrgAuditPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = single(await searchParams);
  const ctx = await getContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/app/frota");
  const header = <PageHeader eyebrow={ctx.org.name} title="Auditoria" description="Quem fez o quê nesta conta, e quando. O registro é automático e não pode ser editado nem apagado." />;
  if (!hasFeature(ctx.plan, "audit")) return <>{header}<UpgradePanel feature="audit" planName={ctx.plan?.name} role={ctx.role} /></>;

  const valid = (d?: string) => (d && ISO.test(d) && !Number.isNaN(Date.parse(d)) ? d : null);
  const { data: members } = await ctx.supabase.rpc("org_member_directory", { p_org: ctx.org.id });
  const people = (members ?? []) as { user_id: string; full_name: string | null; email: string | null; role: OrgRole }[];
  const entity = isAuditEntity(sp.assunto) ? sp.assunto : null;
  const actor = people.find((p) => p.user_id === sp.pessoa)?.user_id ?? null;
  const from = valid(sp.de), to = valid(sp.ate);
  const before = /^\d{1,15}$/.test(sp.antes ?? "") ? Number(sp.antes) : null;
  const { data, error } = await ctx.supabase.rpc("org_audit_feed", { p_org: ctx.org.id, p_entity: entity, p_actor: actor, p_from: from, p_to: to, p_before: before, p_limit: PAGE + 1 });
  const all = (data ?? []) as AuditRow[];
  const rows = all.slice(0, PAGE);
  const filtered = Boolean(entity || actor || from || to);
  const base = Object.entries({ assunto: entity, pessoa: actor, de: from, ate: to }).filter((e): e is [string, string] => Boolean(e[1]));
  const days = new Map<string, AuditRow[]>();
  for (const r of rows) { const d = dayFmt.format(new Date(r.created_at)); days.set(d, [...(days.get(d) ?? []), r]); }

  return (
    <>
      {header}
      <form role="search" className="mb-6 grid grid-cols-2 gap-2.5 lg:grid-cols-[1.2fr_1.2fr_1fr_1fr_auto]">
        <Select name="assunto" defaultValue={entity ?? ""} aria-label="Assunto" className="max-lg:col-span-2"><option value="">Todos os assuntos</option>{Object.entries(AUDIT_ENTITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select name="pessoa" defaultValue={actor ?? ""} aria-label="Pessoa" className="max-lg:col-span-2"><option value="">Todas as pessoas</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name ?? p.email}</option>)}</Select>
        <Input type="date" name="de" defaultValue={from ?? ""} aria-label="De" />
        <Input type="date" name="ate" defaultValue={to ?? ""} aria-label="Até" />
        <div className="flex gap-2 max-lg:col-span-2"><button className={buttonClass("primary", "min-h-12 flex-1")}>Filtrar</button>{filtered && <Link href="/app/frota/auditoria" className={buttonClass("ghost", "min-h-12")}>Limpar</Link>}</div>
      </form>
      {error ? <Notice tone="error">Não foi possível carregar a auditoria.</Notice> : rows.length === 0 ? (
        <EmptyState icon={<ScrollText className="size-6" />} title={before ? "Não há registros mais antigos" : filtered ? "Nada encontrado com esses filtros" : "Nenhuma atividade ainda"} />
      ) : (
        <div className="space-y-5">
          <Card className="divide-y divide-slate-200 overflow-hidden">
          {[...days].map(([day, list]) => (
            <section key={day}>
              <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[17px] font-semibold first-letter:uppercase sm:px-6">{day}</h2>
              <ol className="divide-y divide-slate-200">
                {list.map((r) => {
                  const changes = r.action === "update" ? auditChanges(r.metadata) : [];
                  return (
                    <li key={r.id} className="flex gap-4 px-4 py-3.5 sm:px-6">
                      <time dateTime={r.created_at} className="num w-11 shrink-0 pt-0.5 text-sm text-slate-600">{timeFmt.format(new Date(r.created_at))}</time>
                      <div className="min-w-0"><p className="text-[15px]">{describeAudit(r)}</p>
                        <p className="mt-0.5 text-sm text-slate-600">{r.actor_name ?? (r.actor_id ? "Pessoa sem nome" : "Sistema")}{changes.length > 0 ? ` · ${changes.join(", ")}` : ""}</p></div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          </Card>
          <div className="flex gap-2">
            {before && <Link href={`/app/frota/auditoria?${new URLSearchParams(base)}`} className={buttonClass("ghost")}>Voltar ao início</Link>}
            {all.length > PAGE && <Link href={`/app/frota/auditoria?${new URLSearchParams([...base, ["antes", String(rows[rows.length - 1].id)]])}`} className={buttonClass("secondary")}>Ver mais antigos</Link>}
          </div>
        </div>
      )}
    </>
  );
}
