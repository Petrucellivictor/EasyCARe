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
  const [{ data: monthRecords }, { count: awaiting }] = await Promise.all([
    ctx.supabase.from("maintenance_records").select("total_cost_cents").eq("org_id", ctx.org.id).is("voided_at", null).gte("performed_at", monthStart),
    vehicleIds.length
      ? ctx.supabase.from("service_orders").select("id", { count: "exact", head: true }).in("vehicle_id", vehicleIds).eq("status", "awaiting_approval")
      : Promise.resolve({ count: 0 }),
  ]);
  const monthSpend = (monthRecords ?? []).reduce((a: number, r: { total_cost_cents: number }) => a + r.total_cost_cents, 0);
  return <Dashboard senha={!!senha} firstName={ctx.profile?.full_name?.split(" ")[0]} vehicles={vehicles}
    awaiting={awaiting ?? 0} monthSpend={monthSpend} canAddVehicle={canManage(ctx.role)} />;
}
