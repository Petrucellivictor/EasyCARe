import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText, Download } from "lucide-react";
import { getContext } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { formatBRL, formatDate, formatKm, formatNumber, plural } from "@/lib/format";
import { PERFORMER_LABEL, SYSTEM_LABEL } from "@/lib/labels";
import { EXPORT_ERROR } from "@/lib/export-response";
import { applyHistoryFilters, parseHistoryFilters } from "@/lib/history-filters";
import { vehicleName, vehicleNames, type NamedVehicle } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
import { fetchAll, fetchPage } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import type { MaintenanceRecord } from "@/lib/types";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Histórico" };

type Row = MaintenanceRecord & { vehicles: { make_name: string; model_name: string; plate: string | null } };
const PAGE = 50;

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ veiculo?: string; de?: string; ate?: string; sistema?: string; q?: string; erro?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await getContext();
  const vehicles = await fetchAll<NamedVehicle & { id: string }>((from, to) => ctx.supabase.from("vehicles")
    .select("id, make_name, model_name, model_year, plate", { count: "exact" }).eq("org_id", ctx.org.id).order("make_name").order("model_name").order("plate").order("id").range(from, to));
  const names = vehicleNames(vehicles);
  const parsed = parseHistoryFilters({ veiculo: sp.veiculo, de: sp.de, ate: sp.ate, sistema: sp.sistema, q: sp.q });
  const filterError = "error" in parsed ? parsed.error : null;
  const filters = "error" in parsed ? {} : parsed.filters;
  // O total vem do banco, sobre todos os registros do filtro. A lista mostra uma página.
  const [list, sums] = filterError ? [{ rows: [], total: 0, page: 1, pages: 1 }, null] : await Promise.all([
    fetchPage<Row>(sp.p, PAGE, (from, to) => {
      const q = ctx.supabase.from("maintenance_records")
        .select(`*, vehicles(make_name, model_name, plate)${filters.sistema ? ", filtro:maintenance_record_items!inner(maintenance_catalog!inner(system))" : ""}`, { count: "exact" })
        .eq("org_id", ctx.org.id);
      return applyHistoryFilters(filters.sistema ? q.eq("filtro.maintenance_catalog.system", filters.sistema) : q, filters)
        .order("performed_at", { ascending: false }).order("id").range(from, to).returns<Row[]>();
    }),
    ctx.supabase.rpc("history_totals", {
      p_org: ctx.org.id, p_vehicle: filters.veiculo ?? null, p_from: filters.de ?? null, p_to: filters.ate ?? null, p_system: filters.sistema ?? null, p_q: filters.q ?? null,
    }).single<{ records: number; voided: number; total_cents: number }>().then((r) => mustData(r, "total do histórico")),
  ]);
  const rows = list.rows;
  const totals = sums ?? { records: 0, voided: 0, total_cents: 0 };
  const csvHref = `/api/relatorios/historico.csv?${new URLSearchParams(filters as Record<string, string>).toString()}`;

  return (
    <>
      <PageHeader title="Histórico" description="Linha do tempo de todas as intervenções registradas. Registros anulados permanecem visíveis para auditoria."
        actions={<a href={csvHref} className={buttonClass("secondary")}><Download className="size-4" /> Exportar CSV</a>} />
      {sp.erro === "exportacao" && <div className="mb-4"><Notice tone="error">{EXPORT_ERROR}</Notice></div>}
      {filterError && <div className="mb-4"><Notice tone="error">{filterError}</Notice></div>}
      <Card className="mb-6 p-4">
        <form role="search" className="grid grid-cols-2 items-end gap-3 lg:grid-cols-12">
          <Select name="veiculo" defaultValue={sp.veiculo ?? ""} aria-label="Veículo" className="max-sm:col-span-2 lg:col-span-6">
            <option value="">Todos os veículos</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{names.get(v.id)}</option>)}
          </Select>
          <Select name="sistema" defaultValue={sp.sistema ?? ""} aria-label="Sistema" className="max-sm:col-span-2 lg:col-span-6">
            <option value="">Todos os sistemas</option>
            {Object.entries(SYSTEM_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <label className="lg:col-span-3 text-xs font-semibold text-slate-600">De<Input type="date" name="de" defaultValue={sp.de} className="mt-1 px-2.5 font-normal" /></label>
          <label className="lg:col-span-3 text-xs font-semibold text-slate-600">Até<Input type="date" name="ate" defaultValue={sp.ate} className="mt-1 px-2.5 font-normal" /></label>
          <Input name="q" defaultValue={sp.q} placeholder="Buscar serviço" aria-label="Buscar serviço" className="max-lg:col-span-2 lg:col-span-4" />
          <button className={buttonClass("primary", "min-h-12 max-lg:col-span-2 lg:col-span-2")}>Filtrar</button>
        </form>
      </Card>
      {rows.length === 0 ? (
        <EmptyState icon={<ScrollText className="size-6" />} title="Nenhum registro encontrado" description="Ajuste os filtros ou registre manutenções na página de cada veículo." />
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-600"><span className="num">{formatNumber(totals.records)}</span> {plural(totals.records, "registro", "registros")}{totals.voided > 0 && <> (<span className="num">{formatNumber(totals.voided)}</span> {plural(totals.voided, "anulado, fora do total", "anulados, fora do total")})</>} · total válido <span className="num font-medium">{formatBRL(totals.total_cents)}</span></p>
          <ol className="space-y-3">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/app/veiculos/${r.vehicle_id}?aba=historico`} className={`card flex flex-wrap items-center gap-x-4 gap-y-2 p-4 sm:flex-nowrap hover:shadow-md ${r.voided_at ? "opacity-60" : ""}`}>
                  <div className="num w-24 shrink-0 text-sm max-sm:order-2"><div className="font-medium">{formatDate(r.performed_at)}</div><div className="text-xs text-slate-500">{formatKm(r.km)}</div></div>
                  <div className="min-w-0 max-sm:basis-full sm:flex-1">
                    <div className={`font-medium ${r.voided_at ? "line-through" : ""}`}>{r.title}</div>
                    <div className="truncate text-xs text-slate-500"><VehicleName name={names.get(r.vehicle_id) ?? vehicleName(r.vehicles)} /> · {PERFORMER_LABEL[r.performer_type]}{r.provider_name ? ` · ${r.provider_name}` : ""}{r.voided_at ? " · ANULADO" : ""}</div>
                  </div>
                  <div className="num font-medium whitespace-nowrap max-sm:order-3 max-sm:ml-auto">{formatBRL(r.total_cost_cents)}</div>
                </Link>
              </li>
            ))}
          </ol>
          <Pager {...list} size={PAGE} href={(n) => pageHref("/app/historico", { ...filters }, n)} />
        </>
      )}
    </>
  );
}
