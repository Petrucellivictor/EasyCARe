import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Wrench, Gauge, Warehouse, Wallet, ArrowRight } from "lucide-react";
import { getContext, canManage } from "@/lib/auth";
import { listVehiclesWithStatus, nextDue } from "@/lib/queries";
import { Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { StatusBadge, StatusLegend } from "@/components/maintenance/status";
import { StatusLight } from "@/components/maintenance/StatusLight";
import { MaintenanceRoad } from "@/components/maintenance/MaintenanceRoad";
import { STATUS_SEVERITY } from "@/lib/maintenance/engine";
import { VehicleCard } from "@/components/vehicle/VehicleCard";
import { formatBRL, formatDate, relativeDays, todayIso, vehicleLabel } from "@/lib/format";

export const metadata: Metadata = { title: "Início" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
  const { senha } = await searchParams;
  const ctx = await getContext();
  const vehicles = await listVehiclesWithStatus(ctx.supabase, ctx.org.id);
  const all = vehicles.flatMap((v) => v.schedules.filter((s) => s.is_enabled).map((s) => ({ ...s, vehicle: v })));
  const count = (st: string[]) => all.filter((s) => st.includes(s.status)).length;
  const monthStart = `${todayIso().slice(0, 7)}-01`;
  const { data: monthRecords } = await ctx.supabase.from("maintenance_records").select("total_cost_cents")
    .eq("org_id", ctx.org.id).is("voided_at", null).gte("performed_at", monthStart);
  const monthSpend = (monthRecords ?? []).reduce((a: number, r: { total_cost_cents: number }) => a + r.total_cost_cents, 0);
  const next = nextDue(all);
  const nextVehicle = next ? all.find((s) => s === next)?.vehicle : null;
  const attention = all.filter((s) => ["overdue", "urgent", "soon"].includes(s.status))
    .sort((a, b) => (a.remaining_days ?? 9999) - (b.remaining_days ?? 9999)).slice(0, 8);
  const firstName = ctx.profile?.full_name?.split(" ")[0];
  const attnCount = count(["overdue", "urgent", "soon"]);
  const focus = [...vehicles].sort((a, b) => STATUS_SEVERITY[b.worst] - STATUS_SEVERITY[a.worst])[0];
  const stops = (focus?.schedules ?? [])
    .filter((s) => s.is_enabled && s.due_km != null && ["ok", "scheduled", "soon", "urgent", "overdue"].includes(s.status))
    .map((s) => ({ key: s.catalog_id, name: s.maintenance_catalog.name, dueKm: s.due_km as number, status: s.status }));
  const lights = [
    { label: "Em dia", n: count(["ok", "scheduled"]), cls: "bg-status-ok" },
    { label: "Próximas", n: count(["soon", "urgent"]), cls: "bg-status-soon" },
    { label: "Vencidas", n: count(["overdue"]), cls: "bg-status-overdue" },
  ];

  return (
    <>
      {senha && <div className="mb-4"><Notice tone="success">Senha atualizada com sucesso.</Notice></div>}
      <PageHeader eyebrow={ctx.org.name} title={firstName ? `Olá, ${firstName}` : "Sua garagem"}
        description={vehicles.length === 0 ? "O estado de manutenção dos seus veículos, em um só lugar." : `${vehicles.length} ${vehicles.length === 1 ? "veículo" : "veículos"} · ${attnCount === 0 ? "nada pede atenção agora" : `${attnCount} ${attnCount === 1 ? "item pede" : "itens pedem"} atenção`}`}
        actions={vehicles.length > 0 ? (
          <>
            <LinkButton href={vehicles.length === 1 ? `/app/veiculos/${vehicles[0].id}?aba=visao#km` : "/app/garagem"} variant="secondary"><Gauge className="size-4" /> Atualizar km</LinkButton>
            <LinkButton href={vehicles.length === 1 ? `/app/veiculos/${vehicles[0].id}/registrar` : "/app/manutencoes"}><Wrench className="size-4" /> Registrar manutenção</LinkButton>
          </>
        ) : undefined} />

      {vehicles.length === 0 ? (
        <EmptyState icon={<Warehouse className="size-6" />} title="Bem-vindo ao EasyCARe"
          description="Cadastre seu primeiro veículo (carro, moto, caminhão, ônibus...) e informe a quilometragem. Em seguida, configure o plano de manutenção com os intervalos do manual."
          action={canManage(ctx.role) ? <LinkButton href="/app/veiculos/novo"><Plus className="size-4" /> Cadastrar veículo</LinkButton> : undefined} />
      ) : (
        <div className="stagger space-y-5">
          {focus && (
            <Card className="p-5 sm:p-6">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 className="text-xl font-semibold">Próximas paradas do {focus.make_name} {focus.model_name}</h2>
                {focus.weekly_km_avg ? (
                  <span className="text-sm text-slate-500">Faixa clara: próximos 30 dias, cerca de <span className="num">{Math.round((focus.weekly_km_avg / 7) * 30).toLocaleString("pt-BR")}</span> km no seu ritmo</span>
                ) : <span className="text-sm text-slate-500">Informe a km com frequência para estimarmos seu ritmo.</span>}
              </div>
              {focus.current_km != null && stops.length > 0 ? (
                <MaintenanceRoad currentKm={focus.current_km} weeklyKm={focus.weekly_km_avg} stops={stops} />
              ) : (
                <p className="py-8 text-sm text-slate-500">Sem paradas por quilometragem ainda. Configure os intervalos em km no <Link href={`/app/veiculos/${focus.id}?aba=manutencoes`} className="font-medium text-brand-700 hover:underline">plano de manutenção</Link>.</p>
              )}
            </Card>
          )}

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="p-5 sm:p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Precisa de atenção</h2><StatusLegend /></div>
              {attention.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">Nada pendente nos próximos 30 dias.</p>
              ) : (
                <ul className="-mx-2">
                  {attention.map((s) => (
                    <li key={`${s.vehicle.id}-${s.catalog_id}`}>
                      <Link href={`/app/veiculos/${s.vehicle.id}?aba=manutencoes`} className="flex items-center gap-3 rounded-[14px] px-2 py-2.5 transition-colors hover:bg-slate-50">
                        <StatusLight status={s.status} system={s.maintenance_catalog.system} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-semibold">{s.maintenance_catalog.name}</div>
                          <div className="truncate text-sm text-slate-500">{vehicleLabel(s.vehicle)} · <span className="num">{formatDate(s.estimated_due_date)} ({relativeDays(s.remaining_days)})</span></div>
                        </div>
                        <StatusBadge status={s.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="space-y-5">
              <div className="relative overflow-hidden rounded-[20px] bg-rail p-5 text-white">
                <div className="text-sm font-medium text-[#8fa9ff]">Próxima manutenção prevista</div>
                {next && nextVehicle ? (
                  <>
                    <div className="mt-2 text-lg font-semibold">{next.maintenance_catalog.name}</div>
                    <div className="text-sm text-white/65">{vehicleLabel(nextVehicle)}</div>
                    <div className="num mt-4 text-[28px] leading-none font-semibold">{formatDate(next.estimated_due_date)}</div>
                    <div className="mt-1.5 text-sm text-white/65">{relativeDays(next.remaining_days)} · por {next.due_by === "km" ? "quilometragem estimada" : "tempo"}</div>
                    <Link href={`/app/veiculos/${nextVehicle.id}?aba=manutencoes`} className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-white hover:text-[#8fa9ff]">Ver plano <ArrowRight className="size-4" /></Link>
                  </>
                ) : <p className="mt-2 text-sm text-white/65">Configure os intervalos no plano de manutenção dos veículos.</p>}
              </div>
              <Card className="grid grid-cols-3 divide-x divide-slate-200 py-4">
                {lights.map((l) => (
                  <div key={l.label} className="px-3 text-center">
                    <div className="num text-[26px] leading-none font-semibold">{l.n}</div>
                    <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500"><span className={`size-2 rounded-full ${l.cls}`} aria-hidden />{l.label}</div>
                  </div>
                ))}
              </Card>
              <Card className="flex items-center gap-4 p-5">
                <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200"><Wallet className="size-5" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-500">Gastos do mês</div>
                  <div className="num text-xl font-semibold">{formatBRL(monthSpend)}</div>
                </div>
                <Link href="/app/relatorios" className="text-sm font-semibold text-brand-700 hover:underline">Relatórios</Link>
              </Card>
            </div>
          </div>

          <div>
            <h2 className="mt-5 mb-4 text-lg font-semibold">Seus veículos</h2>
            <div className="stagger grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{vehicles.map((v) => <VehicleCard key={v.id} v={v} />)}</div>
          </div>
        </div>
      )}
    </>
  );
}
