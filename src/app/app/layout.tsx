import { ViewTransition } from "react";
import { Sidebar } from "@/components/app/Sidebar";
import { ForgetDrafts } from "@/components/chat/ForgetDrafts";
import { QuickLog } from "@/components/app/QuickLog";
import { TopBar } from "@/components/app/TopBar";
import { canLog, canManage, getContext } from "@/lib/auth";
import { signOut } from "@/app/(auth)/actions";
import { getWorkshopMemberships } from "@/lib/workshop";
import { blockedVehicles } from "@/lib/fleet/drivers";
import { fetchAll } from "@/lib/paginate";

type Row = { id: string; make_name: string; model_name: string; plate: string | null; current_km: number | null };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContext();
  const [{ count }, workshops, rows, blocked] = await Promise.all([
    ctx.supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    getWorkshopMemberships(),
    // Falha aqui não derruba a tela inteira: a busca fica sem veículos e o registro rápido avisa.
    fetchAll<Row>((from, to) => ctx.supabase.from("vehicles").select("id, make_name, model_name, plate, current_km", { count: "exact" }).eq("org_id", ctx.org.id).is("archived_at", null).order("created_at").order("id").range(from, to).returns<Row[]>()).catch(() => null),
    ctx.role === "driver" ? blockedVehicles(ctx.supabase, ctx.org.id).catch(() => null) : new Set<string>(),
  ]);
  const vehicles = (rows ?? []).map((v) => ({ id: v.id, name: `${v.make_name} ${v.model_name}`, plate: v.plate, km: v.current_km }));
  const logs = canLog(ctx.role);
  const workshopName = workshops[0]?.workshops.name ?? null;
  async function doSignOut() {
    "use server";
    await signOut("local");
  }
  return (
    <div className="min-h-dvh">
      <ForgetDrafts userId={ctx.user.id} />
      <Sidebar orgName={ctx.org.name} planName={ctx.plan?.name ?? "Gratuito"} unread={count ?? 0}
        isStaff={(ctx.profile?.platform_role ?? "user") !== "user"} workshopName={workshopName} signOutAction={doSignOut} vehicles={vehicles} canLog={logs} />
      <QuickLog vehicles={!rows || !blocked ? null : logs ? vehicles.filter((v) => !blocked.has(v.id)) : []} canAdd={canManage(ctx.role)} />
      <div className="no-print sticky top-0 z-20 lg:ml-64"><TopBar vehicles={vehicles} hasWorkshop={!!workshopName} unread={count ?? 0} canLog={logs} /></div>
      <main className="lg:pl-64">
        <div className="mx-auto max-w-[1240px] px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:py-7">
          <ViewTransition default="page">
            <div>{children}</div>
          </ViewTransition>
        </div>
      </main>
    </div>
  );
}
