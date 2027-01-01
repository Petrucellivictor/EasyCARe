import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn } from "lucide-react";
import { getContext } from "@/lib/auth";
import { fetchAll } from "@/lib/paginate";
import { Card, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { HorizontalBars, MonthlyBars } from "@/components/charts/Charts";
import { formatBRL, formatNumber, todayIso } from "@/lib/format";
import { VehicleName } from "@/components/vehicle/VehicleName";
import { topGroups } from "@/lib/top-groups";
import { vehicleName, vehicleNames, type NamedVehicle } from "@/lib/vehicle-name";
import { SYSTEM_LABEL } from "@/lib/labels";
import type { VehicleSystem } from "@/lib/types";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Relatórios" };

type Row = {
  performed_at: string; labor_cost_cents: number; parts_cost_cents: number; total_cost_cents: number; provider_name: string | null; performer_type: string;
  vehicle_id: string; vehicles: NamedVehicle; maintenance_record_items: { maintenance_catalog: { system: VehicleSystem } }[];
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await getContext();
  const year = /^(19|20)\d{2}$/.test(sp.ano ?? "") ? Number(sp.ano) : Number(todayIso().slice(0, 4));
  const [rows, vehicles] = await Promise.all([fetchAll<Row>((from, to) => ctx.supabase.from("maintenance_records")
    .select("performed_at, labor_cost_cents, parts_cost_cents, total_cost_cents, provider_name, performer_type, vehicle_id, vehicles(make_name, model_name, model_year, plate), maintenance_record_items(maintenance_catalog(system))", { count: "exact" })
    .eq("org_id", ctx.org.id).is("voided_at", null).gte("performed_at", `${year}-01-01`).lte("performed_at", `${year}-12-31`)
    .order("performed_at").order("id").range(from, to).returns<Row[]>()),
    fetchAll<NamedVehicle & { id: string }>((from, to) => ctx.supabase.from("vehicles").select("id, make_name, model_name, model_year, plate", { count: "exact" })
      .eq("org_id", ctx.org.id).order("id").range(from, to))]);
  const names = vehicleNames(vehicles);
  const sum = (f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
  const monthly = MONTHS.map((label, i) => {
    const m = rows.filter((r) => Number(r.performed_at.slice(5, 7)) === i + 1);
    return { label, labor: m.reduce((a, r) => a + r.labor_cost_cents, 0) / 100, parts: m.reduce((a, r) => a + r.parts_cost_cents, 0) / 100 };
  });
  const group = (pick: (r: Row) => { key: string; label: string }, rest?: (n: number) => string) =>
    topGroups(rows.map((r) => ({ ...pick(r), cents: r.total_cost_cents })), 8, rest).map((g) => ({ key: g.key, label: g.label, value: g.cents / 100, rest: g.rest }));
  const same = (label: string) => ({ key: label, label });
  const byVehicle = group((r) => ({ key: r.vehicle_id, label: names.get(r.vehicle_id) ?? vehicleName(r.vehicles) }), (n) => `Outros ${n} veículos`);
  const byCategory = group((r) => same(r.maintenance_record_items[0] ? SYSTEM_LABEL[r.maintenance_record_items[0].maintenance_catalog.system] : "Sem categoria"));
  const byProvider = group((r) => same(r.performer_type === "self" ? "Por conta própria" : r.provider_name ?? "Não informado"));

  return (
    <>
      <PageHeader title="Relatórios de gastos" description="Despesas com manutenção por mês, categoria, veículo e oficina."
        actions={<div className="flex gap-1 rounded-xl bg-slate-100 p-1">{[year - 1, year, year + 1].filter((y) => y <= Number(todayIso().slice(0, 4))).map((y) => (
          <Link key={y} href={`/app/relatorios?ano=${y}`} className={`num inline-flex min-h-11 items-center rounded-lg px-4 text-sm ${y === year ? "bg-panel font-medium shadow-sm" : "text-slate-600"}`}>{y}</Link>
        ))}</div>} />
      {rows.length === 0 ? (
        <EmptyState icon={<ChartColumn className="size-6" />} title={`Sem gastos registrados em ${year}`} description="Os relatórios são montados a partir dos serviços registrados com valores." />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label={`Total ${year}`} value={formatBRL(sum((r) => r.total_cost_cents))} />
            <Stat label="Mão de obra" value={formatBRL(sum((r) => r.labor_cost_cents))} />
            <Stat label="Peças" value={formatBRL(sum((r) => r.parts_cost_cents))} />
            <Stat label="Serviços" value={formatNumber(rows.length)} />
          </div>
          <Card className="p-5"><h2 className="mb-3 font-bold">Por mês</h2><MonthlyBars data={monthly} /></Card>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5"><h2 className="mb-3 font-bold">Por veículo</h2><HorizontalBars data={byVehicle.map((d) => (d.rest ? d : { ...d, label: <VehicleName name={d.label} /> }))} /></Card>
            <Card className="p-5"><h2 className="mb-3 font-bold">Por categoria</h2><HorizontalBars data={byCategory} /></Card>
            <Card className="p-5"><h2 className="mb-3 font-bold">Por oficina</h2><HorizontalBars data={byProvider} /></Card>
          </div>
          <p className="text-xs text-slate-500">Categoria considera o sistema do primeiro item do serviço. Exporte os dados detalhados em <Link href="/app/historico" className="text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Histórico › Exportar CSV</Link>.</p>
        </div>
      )}
    </>
  );
}
