import type { Metadata } from "next";
import { getContext, canManage } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { fetchAll } from "@/lib/paginate";
import { listVehiclesWithStatus } from "@/lib/queries";
import { currentDriverVehicleIds } from "@/lib/fleet/drivers";
import { todayIso } from "@/lib/format";
import { vehicleNames } from "@/lib/vehicle-name";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { firstSteps, hasForecast, type PlanRow } from "@/components/dashboard/first-steps";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Início" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
  const { senha } = single(await searchParams);
  const ctx = await getContext();
  const isDriver = ctx.role === "driver";
  const [all, assigned] = await Promise.all([
    listVehiclesWithStatus(ctx.supabase, ctx.org.id),
    isDriver ? currentDriverVehicleIds(ctx.supabase, ctx.org.id, ctx.user.id) : null,
  ]);
  const mine = assigned && all.filter((v) => assigned.has(v.id));
  // Motorista vê o que está com ele. Se o plano não tem atribuição de motorista, os veículos são de uso comum.
  const shared = mine?.length === 0 && ctx.plan?.features?.drivers !== true;
  const vehicles = mine && !shared ? mine : all;
  const scope = mine && !shared ? mine.map((v) => v.id) : null;
  const monthStart = `${todayIso().slice(0, 7)}-01`;
  const manage = canManage(ctx.role);
  // Quem já tem previsão em algum veículo conhece o caminho: os primeiros passos não voltam.
  const newcomer = manage && !vehicles.some((v) => hasForecast(v.schedules));
  const only = <Q,>(q: Q): Q => (scope ? (q as { in(column: string, values: string[]): Q }).in("vehicle_id", scope) : q);
  const [monthRecords, awaitingRes, deadlinesRes, monthFuel, planRes] = await Promise.all([
    fetchAll<{ total_cost_cents: number }>((from, to) => only(ctx.supabase.from("maintenance_records").select("total_cost_cents", { count: "exact" })
      .eq("org_id", ctx.org.id).is("voided_at", null).gte("performed_at", monthStart)).order("id").range(from, to)),
    // Filtra pela conta dona, e não por lista de ids: com 200 veículos o endereço ficaria longo demais. Sem `head`, o erro vem completo.
    only(ctx.supabase.from("service_orders").select("id, vehicles!inner(org_id, archived_at)", { count: "exact" })
      .eq("vehicles.org_id", ctx.org.id).is("vehicles.archived_at", null).eq("status", "awaiting_approval")).limit(1),
    only(ctx.supabase.from("vehicle_deadlines").select("id, title, due_on, vehicle_id").eq("org_id", ctx.org.id)
      .is("completed_at", null).is("canceled_at", null)).order("due_on").limit(6),
    fetchAll<{ total_cents: number }>((from, to) => only(ctx.supabase.from("fuel_logs").select("total_cents", { count: "exact" })
      .eq("org_id", ctx.org.id).is("voided_at", null).gte("filled_at", monthStart)).order("id").range(from, to)),
    newcomer && vehicles.length
      ? ctx.supabase.from("maintenance_schedules").select("vehicle_id, catalog_id, interval_id, baseline_date, vehicles!inner(org_id, archived_at)")
        .eq("vehicles.org_id", ctx.org.id).is("vehicles.archived_at", null).eq("is_enabled", true)
        .or("interval_id.not.is.null,baseline_date.not.is.null").order("computed_at", { ascending: false }).limit(500)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const deadlineRows = mustData(deadlinesRes, "prazos") as { id: string; title: string; due_on: string; vehicle_id: string }[];
  mustData(awaitingRes, "ordens aguardando aprovação");
  const steps = newcomer ? firstSteps(vehicles.map((v) => v.id), mustData(planRes, "primeiros passos") as PlanRow[]) : null;
  const names = vehicleNames(vehicles);
  const deadlines = deadlineRows
    .filter((d) => names.has(d.vehicle_id)).map((d) => ({ ...d, vehicleName: names.get(d.vehicle_id) ?? "" }));
  const monthSpend = monthRecords.reduce((a, r) => a + r.total_cost_cents, 0)
    + monthFuel.reduce((a, r) => a + Number(r.total_cents), 0);
  return <Dashboard senha={!!senha} firstName={ctx.profile?.full_name?.split(" ")[0]} vehicles={vehicles}
    awaiting={awaitingRes.count ?? 0} monthSpend={monthSpend} deadlines={deadlines} canAddVehicle={manage} steps={steps}
    driver={mine && { shared, others: all.length - vehicles.length }} />;
}
