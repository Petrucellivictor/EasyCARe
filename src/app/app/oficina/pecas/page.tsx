import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Package } from "lucide-react";
import { canReceive, requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input } from "@/components/ui/form";
import { Pager, pageHref } from "@/components/ui/Pager";
import { Tabs } from "@/components/ui/Tabs";
import { PartForm } from "@/components/workshop/PartForm";
import { mustData } from "@/lib/db-result";
import { formatBRL } from "@/lib/format";
import { fetchAll } from "@/lib/paginate";
import { formatQty, partDetail, type PartRow } from "@/lib/parts";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Estoque de peças" };
const PATH = "/app/oficina/pecas", PAGE = 50;

export default async function PartsPage({ searchParams }: { searchParams: Promise<{ q?: string; aba?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const w = await requireWorkshop();
  const edit = canReceive(w.wsRole);
  const [all, catalog] = await Promise.all([
    fetchAll<PartRow>((from, to) => w.supabase.rpc("workshop_parts_list", { p_ws: w.workshop.id, p_q: q || null }, { count: "exact" }).order("is_active", { ascending: false }).order("name").order("id").range(from, to).then((r) => ({ ...r, data: r.data as PartRow[] | null }))),
    w.supabase.from("maintenance_catalog").select("id, name").eq("is_active", true).order("sort_order"),
  ]);
  const low = all.filter((p) => p.low), refill = sp.aba === "repor", list = refill ? low : all;
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), page = Math.min(pages, Math.max(1, Math.trunc(Number(sp.p)) || 1));
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Estoque de peças" description="A peça aprovada pelo cliente fica separada e sai do estoque sozinha quando o veículo é entregue." />
      <div className={edit ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]" : ""}>
        <div className="min-w-0">
          <form className="mb-4 flex gap-2" role="search">
            {refill && <input type="hidden" name="aba" value="repor" />}
            <label htmlFor="q" className="sr-only">Buscar peça</label>
            <Input id="q" name="q" defaultValue={q} placeholder="Nome, marca, código ou lugar" />
            <button className={buttonClass("secondary", "min-h-12!")}>Buscar</button>
          </form>
          <Tabs label="Estoque" active={refill ? "repor" : "todas"} items={[{ key: "todas", href: pageHref(PATH, { q }, 1), label: "Todas", count: all.length }, { key: "repor", href: pageHref(PATH, { aba: "repor", q }, 1), label: "Repor", count: low.length }]} />
          {list.length === 0 ? <EmptyState icon={<Package />} title={q ? "Nenhuma peça encontrada" : refill ? "Nada para repor" : "Nenhuma peça cadastrada"}
            description={q ? "Busque por outro nome, marca ou código." : refill ? "Aparece aqui a peça que ficar abaixo do mínimo que você definiu." : edit ? "Cadastre a primeira peça e informe a quantidade que há na prateleira." : "O responsável, o gerente ou o atendente cadastra as peças."} /> : (
            <ul className="card divide-y divide-slate-200 overflow-hidden" aria-label="Peças">
              {list.slice((page - 1) * PAGE, page * PAGE).map((p) => (
                <li key={p.id}>
                  <Link href={`${PATH}/${p.id}`} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 px-4 py-3.5 text-[15px] transition-colors hover:bg-slate-50 sm:px-6">
                    <span className="min-w-0"><span className="block font-display text-lg leading-snug font-semibold">{p.name}{!p.is_active && <span className="ml-2 font-sans text-[15px] font-medium text-slate-600">(desativada)</span>}</span>
                      <span className="block text-slate-600">{[partDetail(p), p.location].filter(Boolean).join(", ")}{(partDetail(p) || p.location) && ", "}<span className="num">{formatBRL(p.price_cents)}</span></span></span>
                    <span className="text-right"><span className={`num block text-[22px] leading-tight font-bold ${p.low ? "text-status-overdue-ink" : ""}`}>{formatQty(p.free)}</span><span className={p.low ? "font-semibold text-status-overdue-ink" : "text-slate-600"}>{Number(p.free) < 0 ? "confira" : p.low ? "repor" : Number(p.free) === 1 ? "livre" : "livres"}</span></span>
                    <ChevronRight className="size-5 text-slate-500" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} size={PAGE} total={list.length} href={(n) => pageHref(PATH, { aba: refill ? "repor" : undefined, q }, n)} />
        </div>
        {edit && <Card className="p-5 sm:p-6"><h2 className="mb-4 text-[22px] font-bold">Nova peça</h2><PartForm catalog={mustData(catalog, "itens de manutenção") as { id: string; name: string }[]} /></Card>}
      </div>
    </>
  );
}
