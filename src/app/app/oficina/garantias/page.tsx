import { ScrollNav } from "@/components/ui/ScrollNav";
import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { attachWarrantyFile } from "../actions";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Field, Input, Select } from "@/components/ui/form";
import { KeepForm } from "@/components/workshop/KeepForm";
import { WarrantyBadge, WarrantyFiles, warrantyLimit, type WarrantyFile } from "@/components/workshop/WarrantyList";
import { formatDate, formatPlate, todayIso } from "@/lib/format";
import { fetchAll } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import { diffDays } from "@/lib/maintenance/dates";
import type { WarrantyState } from "@/lib/workshop-warranty";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Garantias da oficina" };

const PAGE = 60;
type Tab = "vigentes" | "vencendo" | "vencidas";
const TABS: { id: Tab; label: string; state: WarrantyState }[] = [{ id: "vigentes", label: "Vigentes", state: "active" }, { id: "vencendo", label: "Vencem em 30 dias", state: "expiring" }, { id: "vencidas", label: "Vencidas", state: "expired" }];
interface Row {
  id: string; part_name: string; manufacturer: string | null; reference: string | null; lot_number: string | null; installed_at: string; warranty_until: string | null; km_limit: number | null; conditions: string | null;
  service_order_id: string | null; so_number: number | null; customer_name: string | null; make_name: string; model_name: string; plate: string | null; km_reached: boolean; state: WarrantyState; files: number;
}

export default async function WorkshopWarrantiesPage({ searchParams }: { searchParams: Promise<{ aba?: string; q?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const w = await requireWorkshop();
  // Lê todas: os números das abas são contados aqui.
  const loaded = await fetchAll<Row>((from, to) => w.supabase.rpc("workshop_warranties", { p_ws: w.workshop.id, p_q: q || null }, { count: "exact" })
    .order("warranty_until", { nullsFirst: false }).order("id").range(from, to).then((r) => ({ ...r, data: r.data as Row[] | null }))).catch((e: unknown) => { console.error("[easycare] garantias da oficina", e instanceof Error ? e.message : e); return null; });
  const all = loaded ?? [];
  // "Vigentes" inclui as que vencem em breve: elas ainda valem.
  const inTab = (r: Row, s: WarrantyState) => (s === "active" ? r.state !== "expired" : r.state === s);
  const count = (s: WarrantyState) => all.filter((r) => inTab(r, s)).length;
  const tab = TABS.find((t) => t.id === sp.aba) ?? TABS[0];
  const inThisTab = all.filter((r) => inTab(r, tab.state));
  const pages = Math.max(1, Math.ceil(inThisTab.length / PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(sp.p)) || 1));
  const rows = inThisTab.slice((page - 1) * PAGE, page * PAGE);
  const withFiles = rows.filter((r) => r.files > 0).map((r) => r.id);
  const { data: fileRows } = withFiles.length ? await w.supabase.from("warranty_files").select("warranty_id, kind, path, name").in("warranty_id", withFiles) : { data: [] };
  const files = (fileRows ?? []) as (WarrantyFile & { warranty_id: string })[];
  const today = todayIso();
  const href = (t: Tab) => `/app/oficina/garantias?aba=${t}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Garantias" description="Peças e serviços com garantia dada pela oficina. Para registrar uma nova, abra a ordem de serviço." />
      <form className="mb-4 flex max-w-xl gap-2" role="search">
        <input type="hidden" name="aba" value={tab.id} />
        <label htmlFor="q" className="sr-only">Buscar garantia</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Peça, cliente, placa, lote ou número da OS" />
        <button className={buttonClass("primary", "min-h-12")}>Buscar</button>
      </form>
      <ScrollNav label="Situação das garantias" activeKey={tab.id} className="mb-5 flex gap-1.5 p-px pb-1">
        {TABS.map((t) => (
          <Link key={t.id} href={href(t.id)} aria-current={t.id === tab.id ? "page" : undefined} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold ${t.id === tab.id ? "bg-brand-600 text-white" : "bg-panel text-slate-600 ring-1 ring-slate-200 hover:text-ink"}`}>
            {t.label} <span className={`num rounded-full px-1.5 text-xs ${t.id === tab.id ? "bg-white/20" : "bg-slate-100"}`}>{count(t.state)}</span></Link>
        ))}
      </ScrollNav>
      {!loaded ? <Notice tone="error">Não foi possível carregar as garantias agora. Atualize a página.</Notice>
        : rows.length === 0 ? <EmptyState icon={<ShieldCheck className="size-6" />} title={q ? "Nada encontrado nesta situação" : tab.id === "vigentes" ? "Nenhuma garantia vigente" : tab.id === "vencendo" ? "Nada vence nos próximos 30 dias" : "Nenhuma garantia vencida"} description={q ? "Confira as outras abas ou busque por outro termo." : "As garantias registradas nas ordens de serviço aparecem aqui."} /> : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => {
            const days = r.warranty_until ? diffDays(today, r.warranty_until) : null;
            const mine = files.filter((f) => f.warranty_id === r.id);
            return (
              <li key={r.id}><Card className="h-full p-5 text-sm">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-base font-bold">{r.part_name}</h2><p className="text-xs text-slate-500">{[r.manufacturer, r.reference && `ref. ${r.reference}`, r.lot_number && `lote ${r.lot_number}`].filter(Boolean).join(", ")}</p></div><WarrantyBadge state={r.state} /></div>
                <p className="mt-2">Válida <span className="num font-semibold">{warrantyLimit(r)}</span>{r.state === "expiring" && days != null && <> ({days === 0 ? "vence hoje" : `faltam ${days} ${days === 1 ? "dia" : "dias"}`})</>}{r.km_reached && " (limite de km atingido)"}</p>
                <p className="text-slate-600">Instalada em <span className="num">{formatDate(r.installed_at)}</span></p>
                <p className="mt-2 text-slate-600">{r.customer_name ?? "Cliente"}, {r.make_name} {r.model_name} <span className="num">{formatPlate(r.plate)}</span></p>
                {r.conditions && <p className="mt-1 text-xs text-slate-500">{r.conditions}</p>}
                <div className="flex flex-wrap items-center gap-x-4">
                  {r.service_order_id && <Link href={`/app/oficina/os/${r.service_order_id}`} className="mt-1 inline-flex min-h-11 items-center font-semibold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">OS&nbsp;<span className="num">{r.so_number}</span></Link>}
                  <WarrantyFiles files={mine} />
                </div>
                {mine.length < 6 && (
                  <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand-700">Anexar nota ou foto</summary>
                    <KeepForm action={attachWarrantyFile} submitLabel="Anexar" pendingText="Enviando…" variant="secondary" resetOnOk className="pt-2">
                      <input type="hidden" name="id" value={r.id} />
                      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
                        <Field label="Tipo" htmlFor={`k-${r.id}`}><Select id={`k-${r.id}`} name="kind"><option value="invoice">Nota fiscal</option><option value="photo">Foto da peça</option></Select></Field>
                        <Field label="Arquivo" htmlFor={`f-${r.id}`}><Input id={`f-${r.id}`} name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required /></Field>
                      </div>
                    </KeepForm></details>
                )}
              </Card></li>
            );
          })}
        </ul>
      )}
      <Pager page={page} pages={pages} size={PAGE} total={inThisTab.length} href={(n) => pageHref("/app/oficina/garantias", { aba: tab.id, q }, n)} />
    </>
  );
}
