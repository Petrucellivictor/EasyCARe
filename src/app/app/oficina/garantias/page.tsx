import { Tabs } from "@/components/ui/Tabs";
import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { attachWarrantyFile } from "../actions";
import { EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Field, Input, Select } from "@/components/ui/form";
import { Plate } from "@/components/vehicle/Plate";
import { Fold } from "@/components/workshop/Fold";
import { KeepForm } from "@/components/workshop/KeepForm";
import { WarrantyBadge, WarrantyFiles, warrantyLimit, type WarrantyFile } from "@/components/workshop/WarrantyList";
import { formatDate, todayIso } from "@/lib/format";
import { fetchAll } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import { diffDays } from "@/lib/maintenance/dates";
import type { WarrantyState } from "@/lib/workshop-warranty";
import { single } from "@/lib/search-params";

import { usageUnit } from "@/lib/usage";
import type { VehicleType } from "@/lib/types";

export const metadata: Metadata = { title: "Garantias da oficina" };

const PAGE = 60;
type Tab = "vigentes" | "vencendo" | "vencidas";
const TABS: { id: Tab; label: string; state: WarrantyState }[] = [{ id: "vigentes", label: "Vigentes", state: "active" }, { id: "vencendo", label: "Vencem em 30 dias", state: "expiring" }, { id: "vencidas", label: "Vencidas", state: "expired" }];
interface Row {
  id: string; part_name: string; manufacturer: string | null; reference: string | null; lot_number: string | null; installed_at: string; warranty_until: string | null; km_limit: number | null; conditions: string | null;
  service_order_id: string | null; so_number: number | null; customer_name: string | null; make_name: string; model_name: string; plate: string | null; vehicle_type: VehicleType; hull_registration: string | null; km_reached: boolean; state: WarrantyState; files: number;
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
        <Input id="q" name="q" defaultValue={q} placeholder="Peça, cliente, placa, inscrição, lote ou OS" />
        <button className={buttonClass("secondary", "min-h-12!")}>Buscar</button>
      </form>
      <Tabs label="Situação das garantias" active={tab.id} items={TABS.map((t) => ({ key: t.id, href: href(t.id), label: t.label, count: count(t.state) }))} />
      {!loaded ? <Notice tone="error">Não foi possível carregar as garantias agora. Atualize a página.</Notice>
        : rows.length === 0 ? <EmptyState icon={<ShieldCheck />} title={q ? "Nada encontrado nesta situação" : tab.id === "vigentes" ? "Nenhuma garantia vigente" : tab.id === "vencendo" ? "Nada vence nos próximos 30 dias" : "Nenhuma garantia vencida"} description={q ? "Confira as outras abas ou busque por outro termo." : "As garantias registradas nas ordens de serviço aparecem aqui."} /> : (
        <ul className="card divide-y divide-slate-200">
          {rows.map((r) => {
            const days = r.warranty_until ? diffDays(today, r.warranty_until) : null;
            const mine = files.filter((f) => f.warranty_id === r.id);
            return (
              <li key={r.id} className="px-5 py-4 text-[15px] sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                  <div className="min-w-0 flex-1 basis-64">
                    <h2 className="text-lg leading-snug font-semibold">{r.part_name}</h2>
                    <p className="text-slate-600">{[r.manufacturer, r.reference && `ref. ${r.reference}`, r.lot_number && `lote ${r.lot_number}`].filter(Boolean).join(", ")}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1"><Plate plate={r.plate} hull={r.hull_registration} type={r.vehicle_type} size="sm" /><span>{r.make_name} {r.model_name}</span><span className="text-slate-600">{r.customer_name ?? "Cliente"}</span></p>
                  </div>
                  <div className="sm:text-right">
                    <WarrantyBadge state={r.state} />
                    <p className="mt-1">Válida <span className="num font-semibold">{warrantyLimit(r, r.vehicle_type)}</span></p>
                    {r.state === "expiring" && days != null && <p className="font-semibold text-status-soon-ink">{days === 0 ? "vence hoje" : `faltam ${days} ${days === 1 ? "dia" : "dias"}`}</p>}
                    {r.km_reached && <p>limite de {usageUnit(r.vehicle_type) === "h" ? "horas de motor" : "km"} atingido</p>}
                    <p className="text-slate-600">Instalada em <span className="num">{formatDate(r.installed_at)}</span></p>
                  </div>
                </div>
                {r.conditions && <p className="mt-1 max-w-2xl text-slate-600">{r.conditions}</p>}
                <div className="flex flex-wrap items-center gap-x-4">
                  {r.service_order_id && <Link href={`/app/oficina/os/${r.service_order_id}`} className="link inline-flex min-h-11 items-center">OS&nbsp;<span className="num">{r.so_number}</span></Link>}
                  <WarrantyFiles files={mine} />
                {mine.length < 6 && (
                  <Fold label="Anexar nota ou foto" className="open:basis-full">
                    <KeepForm action={attachWarrantyFile} submitLabel="Anexar" pendingText="Enviando…" variant="secondary" resetOnOk className="max-w-2xl pt-2 pb-2">
                      <input type="hidden" name="id" value={r.id} />
                      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
                        <Field label="Tipo" htmlFor={`k-${r.id}`}><Select id={`k-${r.id}`} name="kind"><option value="invoice">Nota fiscal</option><option value="photo">Foto da peça</option></Select></Field>
                        <Field label="Arquivo" htmlFor={`f-${r.id}`}><Input id={`f-${r.id}`} name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required /></Field>
                      </div>
                    </KeepForm></Fold>
                )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} pages={pages} size={PAGE} total={inThisTab.length} href={(n) => pageHref("/app/oficina/garantias", { aba: tab.id, q }, n)} />
    </>
  );
}
