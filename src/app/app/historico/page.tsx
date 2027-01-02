import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText, Download } from "lucide-react";
import { getContext } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { formatBRL, formatDate, formatNumber, plural } from "@/lib/format";
import { PERFORMER_LABEL, SYSTEM_LABEL } from "@/lib/labels";
import { EXPORT_ERROR } from "@/lib/export-response";
import { applyHistoryFilters, parseHistoryFilters } from "@/lib/history-filters";
import { vehicleName, vehicleNames, type NamedVehicle } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
import { fetchAll, fetchPage } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import type { MaintenanceRecord, VehicleType } from "@/lib/types";
import { FilterPanel } from "@/components/listing/FilterPanel";
import { single } from "@/lib/search-params";

import { formatUsage } from "@/lib/usage";

export const metadata: Metadata = { title: "Histórico" };

type Row = MaintenanceRecord & { vehicles: { make_name: string; model_name: string; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType } };
const PAGE = 50;
const monthLabel = (m: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`));

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ veiculo?: string; de?: string; ate?: string; sistema?: string; q?: string; erro?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await getContext();
  const vehicles = await fetchAll<NamedVehicle & { id: string }>((from, to) => ctx.supabase.from("vehicles")
    .select("id, make_name, model_name, model_year, plate, hull_registration, vehicle_type", { count: "exact" }).eq("org_id", ctx.org.id).order("make_name").order("model_name").order("plate").order("id").range(from, to));
  const names = vehicleNames(vehicles);
  const parsed = parseHistoryFilters({ veiculo: sp.veiculo, de: sp.de, ate: sp.ate, sistema: sp.sistema, q: sp.q });
  const filterError = "error" in parsed ? parsed.error : null;
  const filters = "error" in parsed ? {} : parsed.filters;
  // O total vem do banco, sobre todos os registros do filtro. A lista mostra uma página.
  const [list, sums] = filterError ? [{ rows: [], total: 0, page: 1, pages: 1 }, null] : await Promise.all([
    fetchPage<Row>(sp.p, PAGE, (from, to) => {
      const q = ctx.supabase.from("maintenance_records")
        .select(`*, vehicles(make_name, model_name, plate, hull_registration, vehicle_type)${filters.sistema ? ", filtro:maintenance_record_items!inner(maintenance_catalog!inner(system))" : ""}`, { count: "exact" })
        .eq("org_id", ctx.org.id);
      return applyHistoryFilters(filters.sistema ? q.eq("filtro.maintenance_catalog.system", filters.sistema) : q, filters)
        .order("performed_at", { ascending: false }).order("id").range(from, to).returns<Row[]>();
    }),
    ctx.supabase.rpc("history_totals", {
      p_org: ctx.org.id, p_vehicle: filters.veiculo ?? null, p_from: filters.de ?? null, p_to: filters.ate ?? null, p_system: filters.sistema ?? null, p_q: filters.q ?? null,
    }).single<{ records: number; voided: number; total_cents: number }>().then((r) => mustData(r, "total do histórico")),
  ]);
  const rows = list.rows;
  const months = [...Map.groupBy(rows, (r) => r.performed_at.slice(0, 7))];
  const totals = sums ?? { records: 0, voided: 0, total_cents: 0 };
  const csvHref = `/api/relatorios/historico.csv?${new URLSearchParams(filters as Record<string, string>).toString()}`;

  return (
    <>
      <PageHeader title="Histórico" description="Linha do tempo de todas as intervenções registradas. Registros anulados permanecem visíveis para auditoria."
        actions={<a href={csvHref} className={buttonClass("secondary")}><Download className="size-4" /> Exportar CSV</a>} />
      {sp.erro === "exportacao" && <div className="mb-4"><Notice tone="error">{EXPORT_ERROR}</Notice></div>}
      {filterError && <div className="mb-4"><Notice tone="error">{filterError}</Notice></div>}
      <div className="mb-6"><FilterPanel defaultOpen={Boolean(filterError)} count={[sp.veiculo, sp.sistema, sp.de, sp.ate, sp.q].filter(Boolean).length}><Card className="p-4">
        <form role="search" className="grid grid-cols-2 items-end gap-3 lg:grid-cols-12">
          <Select name="veiculo" defaultValue={sp.veiculo ?? ""} aria-label="Veículo" className="max-sm:col-span-2 lg:col-span-6">
            <option value="">Todos os veículos</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{names.get(v.id)}</option>)}
          </Select>
          <Select name="sistema" defaultValue={sp.sistema ?? ""} aria-label="Sistema" className="max-sm:col-span-2 lg:col-span-6">
            <option value="">Todos os sistemas</option>
            {Object.entries(SYSTEM_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <label className="lg:col-span-3 text-[13px] font-semibold text-slate-600">De<Input type="date" name="de" defaultValue={sp.de} className="mt-1 px-2.5 font-normal" /></label>
          <label className="lg:col-span-3 text-[13px] font-semibold text-slate-600">Até<Input type="date" name="ate" defaultValue={sp.ate} className="mt-1 px-2.5 font-normal" /></label>
          <Input name="q" defaultValue={sp.q} placeholder="Buscar serviço" aria-label="Buscar serviço" className="max-lg:col-span-2 lg:col-span-4" />
          <button className={buttonClass("primary", "min-h-12 max-lg:col-span-2 lg:col-span-2")}>Filtrar</button>
        </form>
      </Card></FilterPanel></div>
      {rows.length === 0 ? (
        <EmptyState icon={<ScrollText className="size-6" />} title="Nenhum registro encontrado" description="Ajuste os filtros ou registre manutenções na página de cada veículo." />
      ) : (
        <>
          <p className="mb-4 text-[15px] text-slate-600"><span className="num">{formatNumber(totals.records)}</span> {plural(totals.records, "registro", "registros")}{totals.voided > 0 && <> (<span className="num">{formatNumber(totals.voided)}</span> {plural(totals.voided, "anulado, fora do total", "anulados, fora do total")})</>} · total válido <span className="num text-lg font-bold text-ink">{formatBRL(totals.total_cents)}</span></p>
          <div className="space-y-6">
            {months.map(([month, list]) => (
              <section key={month} aria-label={monthLabel(month)}>
                <h2 className="mb-2 text-[19px] font-bold first-letter:uppercase">{monthLabel(month)}</h2>
                <ol className="card divide-y divide-slate-200 overflow-hidden">
                  {list.map((r) => (
                    <li key={r.id}>
                      <Link href={`/app/veiculos/${r.vehicle_id}?aba=historico`} className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3.5 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-5">
                        <span className="num text-center leading-none"><span className="sr-only">{formatDate(r.performed_at)}</span><span aria-hidden className="block text-[28px] font-bold">{r.performed_at.slice(8, 10)}</span></span>
                        <span className="min-w-0">
                          <span className={`block text-base font-semibold ${r.voided_at ? "line-through" : ""}`}>{r.title}</span>
                          <span className="block text-[15px] text-slate-600"><VehicleName name={names.get(r.vehicle_id) ?? vehicleName(r.vehicles)} /> · <span className="num whitespace-nowrap">{formatUsage(r.km, r.vehicles.vehicle_type)}</span> · {PERFORMER_LABEL[r.performer_type]}{r.provider_name ? ` · ${r.provider_name}` : ""}{r.voided_at ? <span className="font-semibold text-status-overdue-ink"> · ANULADO</span> : ""}</span>
                        </span>
                        <span className={`num text-lg font-semibold whitespace-nowrap ${r.voided_at ? "text-slate-500 line-through" : ""}`}>{formatBRL(r.total_cost_cents)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
          <Pager {...list} size={PAGE} href={(n) => pageHref("/app/historico", { ...filters }, n)} />
        </>
      )}
    </>
  );
}
