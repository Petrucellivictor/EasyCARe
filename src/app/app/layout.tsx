import { ViewTransition } from "react";
import { Sidebar } from "@/components/app/Sidebar";
import { ForgetDrafts } from "@/components/chat/ForgetDrafts";
import { CommandPalette } from "@/components/app/CommandPalette";
import { getContext } from "@/lib/auth";
import { signOut } from "@/app/(auth)/actions";
import { getWorkshopMemberships } from "@/lib/workshop";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContext();
  const [{ count }, workshops, { data: vehicleRows }] = await Promise.all([
    ctx.supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    getWorkshopMemberships(),
    ctx.supabase.from("vehicles").select("id, make_name, model_name, plate").eq("org_id", ctx.org.id).is("archived_at", null).order("created_at").limit(100),
  ]);
  const vehicles = ((vehicleRows ?? []) as { id: string; make_name: string; model_name: string; plate: string | null }[])
    .map((v) => ({ id: v.id, name: `${v.make_name} ${v.model_name}`, plate: v.plate }));
  const workshopName = workshops[0]?.workshops.name ?? null;
  async function doSignOut() {
    "use server";
    await signOut("local");
  }
  return (
    <div className="min-h-dvh">
      <ForgetDrafts userId={ctx.user.id} />
      <Sidebar orgName={ctx.org.name} planName={ctx.plan?.name ?? "Gratuito"} unread={count ?? 0}
        isStaff={(ctx.profile?.platform_role ?? "user") !== "user"} workshopName={workshopName} signOutAction={doSignOut} vehicles={vehicles} />
      <main className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:py-8">
          <div className="no-print mb-8 hidden items-center gap-3 lg:flex">
            <CommandPalette vehicles={vehicles} hasWorkshop={!!workshopName} />
          </div>
          <ViewTransition default="page">
            <div>{children}</div>
          </ViewTransition>
        </div>
      </main>
    </div>
  );
}
