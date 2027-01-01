import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { ChevronDown } from "lucide-react";
import { mustData } from "@/lib/db-result";
import { fetchPage } from "@/lib/paginate";
import { adminWorkshopFilter } from "@/lib/admin-workshop-search";
import { Pager, pageHref } from "@/components/ui/Pager";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { VEHICLE_TYPE_LABEL, WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { formatDate, formatNumber, plural } from "@/lib/format";
import type { Workshop, WorkshopStatus } from "@/lib/types";
import { setWorkshopStatus } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Oficinas" };
const PAGE = 25;
const FILTERS: WorkshopStatus[] = ["pending", "approved", "suspended"];

const DONE: Record<string, string> = {
  approved: "Oficina aprovada e avisada.", pending: "Oficina de volta à análise e avisada.", suspended: "Oficina suspensa e avisada.",
  igual: "A oficina já estava nesta situação. Nada mudou.",
};

export default async function AdminWorkshops({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; p?: string; feito?: string; avisados?: string }> }) {
  const { status, q, p, feito, avisados } = single(await searchParams);
  const current: WorkshopStatus = FILTERS.includes(status as WorkshopStatus) ? (status as WorkshopStatus) : "pending";
  const ctx = await requireStaff(["admin", "support"]);
  // Análise: a mais antiga primeiro. Nas outras listas, a que mudou por último.
  const term = adminWorkshopFilter(q);
  const search = term ? (q ?? "").trim() : undefined;
  const [found, counts] = await Promise.all([
    fetchPage<Workshop>(p, PAGE, (from, to) => {
      const query = ctx.supabase.from("workshops").select("*", { count: "exact" }).eq("status", current);
      return (term ? query.or(term) : query).order(current === "pending" ? "created_at" : "updated_at", { ascending: current === "pending" }).order("id").range(from, to).returns<Workshop[]>();
    }),
    // Na busca, cada situação mostra quantas achou: a oficina procurada pode estar em outra aba.
    term ? Promise.all(FILTERS.map(async (f) => {
      const res = await ctx.supabase.from("workshops").select("id", { count: "exact" }).eq("status", f).or(term).limit(1);
      mustData(res, "oficinas por situação");
      return res.count ?? 0;
    })) : null,
  ]);
  const list = found.rows;
  const elsewhere = counts?.some((n, i) => n > 0 && FILTERS[i] !== current) ?? false;
  const back = { q: search, p: found.page > 1 ? String(found.page) : undefined };
  const told = Math.max(0, Math.trunc(Number(avisados)) || 0);
  return (
    <>
      <PageHeader title="Oficinas" description="Confira CNPJ e dados de contato antes de aprovar. Só oficinas aprovadas aparecem na busca e recebem agendamentos." />
      {feito && Object.hasOwn(DONE, feito) && <div className="mb-4"><Notice tone={feito === "igual" ? "info" : "success"}>{DONE[feito]}{feito === "suspended" && (told ? <> <span className="num">{told}</span> {plural(told, "pessoa de conta cliente foi avisada", "pessoas de contas clientes foram avisadas")}.</> : " Nenhum cliente tinha horário futuro ou OS aberta.")}</Notice></div>}
      <form role="search" className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="status" value={current} />
        <div className="min-w-56 flex-1"><label htmlFor="q" className="mb-1.5 block text-sm font-semibold">Nome ou CNPJ</label><Input id="q" name="q" type="search" maxLength={100} defaultValue={q ?? ""} /></div>
        <button className={buttonClass("secondary", "min-h-12")}>Buscar</button>
        {search && <Link href={pageHref("/admin/oficinas", { status: current }, 1)} className={buttonClass("ghost", "min-h-12")}>Limpar</Link>}
      </form>
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Filtrar por situação">
        {FILTERS.map((f, i) => <Link key={f} href={pageHref("/admin/oficinas", { status: f, q: search }, 1)} aria-current={f === current ? "page" : undefined} className={buttonClass(f === current ? "primary" : "secondary")}>{WORKSHOP_STATUS_LABEL[f]}{counts && <span className="num"> ({formatNumber(counts[i])})</span>}</Link>)}
      </nav>
      {list.length === 0 ? <EmptyState title={search ? "Nenhuma oficina encontrada nesta situação" : "Nenhuma oficina nesta situação"} description={!search ? undefined : elsewhere ? "Há resultados em outra situação. Veja os números acima." : "Confira o nome ou o CNPJ."} /> : (
        <div className="space-y-3">
          {list.map((w) => (
            <Card key={w.id} className="flex flex-wrap items-start justify-between gap-4 p-5 text-sm">
              <div className="min-w-0">
                <h2 className="font-bold">{w.name} {w.legal_name && <span className="font-normal text-slate-500">· {w.legal_name}</span>}</h2>
                <p className="num text-slate-600">CNPJ {w.cnpj ? w.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : "não informado"}</p>
                <p className="text-slate-600">{[w.street, w.number, w.district, w.city, w.state].filter(Boolean).join(", ")} · {w.phone ?? "sem telefone"} · {w.email ?? "sem e-mail"}</p>
                <p className="text-xs text-slate-500">Atende: {w.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t]).join(", ")} · cadastrada em {formatDate(w.created_at)}</p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:w-80">
                {current !== "approved" && <Move id={w.id} from={current} to="approved" label={current === "suspended" ? "Reativar" : "Aprovar"} variant="primary" back={back} />}
                {current === "suspended" && <Move id={w.id} from={current} to="pending" label="Voltar para análise" variant="secondary" back={back} />}
                {current !== "suspended" && (
                  <details className="group">
                    <summary className={buttonClass("danger", "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>Suspender <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></summary>
                    <ActionForm action={setWorkshopStatus} submitLabel="Confirmar suspensão" pendingText="Suspendendo…" variant="danger" className="mt-3 rounded-[16px] bg-slate-50 p-4" submitClassName="w-full">
                      <input type="hidden" name="id" value={w.id} /><input type="hidden" name="from" value={current} /><input type="hidden" name="status" value="suspended" /><Back {...back} />
                      <Field label="Motivo" name="reason" htmlFor={`reason-${w.id}`} hint="Fica só na auditoria. A oficina e os clientes não recebem este texto." required><Textarea id={`reason-${w.id}`} name="reason" required minLength={5} maxLength={500} /></Field>
                      <label className="flex min-h-11 items-start gap-3 text-slate-700"><input type="checkbox" name="confirm" className="mt-0.5 size-5 shrink-0" /><span>Confirmo: a oficina sai da busca. Ela e os clientes com horário futuro ou OS aberta são avisados. Nenhum horário é cancelado.</span></label>
                    </ActionForm>
                  </details>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Pager {...found} size={PAGE} href={(n) => pageHref("/admin/oficinas", { status: current, q: search }, n)} />
    </>
  );
}

/** A ação volta para a mesma busca e página. */
function Back({ q, p }: { q?: string; p?: string }) {
  return <>{q && <input type="hidden" name="q" value={q} />}{p && <input type="hidden" name="p" value={p} />}</>;
}

function Move({ id, from, to, label, variant, back }: { back: { q?: string; p?: string }; id: string; from: WorkshopStatus; to: WorkshopStatus; label: string; variant: "primary" | "secondary" }) {
  return (
    <ActionForm action={setWorkshopStatus} submitLabel={label} variant={variant} submitClassName="w-full">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="status" value={to} /><Back {...back} />
    </ActionForm>
  );
}
