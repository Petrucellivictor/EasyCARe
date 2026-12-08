import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Wrench, Gauge, Warehouse, CircleCheck, CalendarClock, TriangleAlert, Wallet } from "lucide-react";
import { getContext, canManage } from "@/lib/auth";
import { listVehiclesWithStatus, nextDue } from "@/lib/queries";
import { Card, EmptyState, LinkButton, Notice, PageHeader, Stat } from "@/components/ui/primitives";
import { StatusBadge, StatusLegend } from "@/components/maintenance/status";
import { VehicleCard } from "@/components/vehicle/VehicleCard";
import { formatBRL, formatDate, relativeDays, todayIso, vehicleLabel } from "@/lib/format";
import { STATUS_STYLE } from "@/lib/labels";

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

  return (
    <>
      {senha && <div className="mb-4"><Notice tone="success">Senha atualizada com sucesso.</Notice></div>}
      <PageHeader eyebrow={ctx.org.name} title={firstName ? `Olá, ${firstName}` : "Início"} description="O estado de manutenção dos seus veículos, em um só lugar."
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
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Veículos" value={vehicles.length} icon={<Warehouse className="size-4" />} hint={ctx.plan?.max_vehicles ? `Limite do plano: ${ctx.plan.max_vehicles}` : "Sem limite"} />
            <Stat label="Em dia" value={count(["ok", "scheduled"])} icon={<CircleCheck className="size-4" />} tone="bg-green-50 text-status-ok-ink" hint="Manutenções em dia ou programadas" />
            <Stat label="Próximas" value={count(["soon", "urgent"])} icon={<CalendarClock className="size-4" />} tone="bg-amber-50 text-status-soon-ink" hint="Nos próximos 30 dias ou km" />
            <Stat label="Vencidas" value={count(["overdue"])} icon={<TriangleAlert className="size-4" />} tone="bg-red-50 text-status-overdue-ink" hint="Precisam de atenção" />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Precisa de atenção</h2><StatusLegend /></div>
              {attention.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">Nada pendente nos próximos 30 dias. 👏</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {attention.map((s) => (
                    <li key={`${s.vehicle.id}-${s.catalog_id}`}>
                      <Link href={`/app/veiculos/${s.vehicle.id}?aba=manutencoes`} className="flex items-center gap-3 py-3 hover:bg-slate-50/60">
                        <span className={`size-2.5 shrink-0 rounded-full ${STATUS_STYLE[s.status].dot}`} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{s.maintenance_catalog.name}</div>
                          <div className="truncate text-xs text-slate-500">{vehicleLabel(s.vehicle)} · <span className="num">{formatDate(s.estimated_due_date)} ({relativeDays(s.remaining_days)})</span></div>
                        </div>
                        <StatusBadge status={s.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="space-y-4">
              <Card className="relative overflow-hidden bg-brand-950 p-5 text-white">
                <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-brand-600/40 blur-2xl" />
                <div className="relative">
                  <div className="text-xs font-medium uppercase tracking-wider text-brand-300">Próxima manutenção prevista</div>
                  {next && nextVehicle ? (
                    <>
                      <div className="mt-2 text-lg font-semibold">{next.maintenance_catalog.name}</div>
                      <div className="text-sm text-white/70">{vehicleLabel(nextVehicle)}</div>
                      <div className="num mt-3 text-2xl font-semibold">{formatDate(next.estimated_due_date)}</div>
                      <div className="text-sm text-white/70">{relativeDays(next.remaining_days)} · por {next.due_by === "km" ? "quilometragem estimada" : "tempo"}</div>
                    </>
                  ) : <p className="mt-2 text-sm text-white/70">Configure os intervalos no plano de manutenção dos veículos.</p>}
                </div>
              </Card>
              <Stat label="Gastos do mês" value={formatBRL(monthSpend)} icon={<Wallet className="size-4" />} hint={<Link href="/app/relatorios" className="text-brand-700 hover:underline">Ver relatórios</Link>} />
            </div>
          </div>

          <h2 className="mt-10 mb-4 font-semibold">Seus veículos</h2>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{vehicles.map((v) => <VehicleCard key={v.id} v={v} />)}</div>
        </>
      )}
    </>
  );
}
