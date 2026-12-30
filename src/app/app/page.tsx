import type { Metadata } from "next";
import { getContext, canManage } from "@/lib/auth";
import { listVehiclesWithStatus } from "@/lib/queries";
import { todayIso } from "@/lib/format";
import { Dashboard } from "@/components/dashboard/Dashboard";

export const metadata: Metadata = { title: "Início" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
  const { senha } = await searchParams;
  const ctx = await getContext();
  const vehicles = await listVehiclesWithStatus(ctx.supabase, ctx.org.id);
  const monthStart = `${todayIso().slice(0, 7)}-01`;
  const vehicleIds = vehicles.map((v) => v.id);
  const [{ data: monthRecords }, { count: awaiting }, { data: deadlineRows }, { data: monthFuel }] = await Promise.all([
    ctx.supabase.from("maintenance_records").select("total_cost_cents").eq("org_id", ctx.org.id).is("voided_at", null).gte("performed_at", monthStart),
    vehicleIds.length
      ? ctx.supabase.from("service_orders").select("id", { count: "exact", head: true }).in("vehicle_id", vehicleIds).eq("status", "awaiting_approval")
      : Promise.resolve({ count: 0 }),
    ctx.supabase.from("vehicle_deadlines").select("id, title, due_on, vehicle_id").eq("org_id", ctx.org.id)
      .is("completed_at", null).is("canceled_at", null).order("due_on").limit(6),
    ctx.supabase.from("fuel_logs").select("total_cents").eq("org_id", ctx.org.id).is("voided_at", null).gte("filled_at", monthStart).limit(5000),
  ]);
  const names = new Map(vehicles.map((v) => [v.id, `${v.make_name} ${v.model_name}`]));
  const deadlines = ((deadlineRows ?? []) as { id: string; title: string; due_on: string; vehicle_id: string }[])
    .filter((d) => names.has(d.vehicle_id)).map((d) => ({ ...d, vehicleName: names.get(d.vehicle_id) ?? "" }));
  const monthSpend = (monthRecords ?? []).reduce((a: number, r: { total_cost_cents: number }) => a + r.total_cost_cents, 0)
    + (monthFuel ?? []).reduce((a: number, r: { total_cents: number }) => a + Number(r.total_cents), 0);
  return <Dashboard senha={!!senha} firstName={ctx.profile?.full_name?.split(" ")[0]} vehicles={vehicles}
    awaiting={awaiting ?? 0} monthSpend={monthSpend} deadlines={deadlines} canAddVehicle={canManage(ctx.role)} />;
}
