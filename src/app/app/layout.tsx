import { Sidebar } from "@/components/app/Sidebar";
import { getContext } from "@/lib/auth";
import { signOut } from "@/app/(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContext();
  const { count } = await ctx.supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  async function doSignOut() {
    "use server";
    await signOut("local");
  }
  return (
    <div className="min-h-dvh">
      <Sidebar orgName={ctx.org.name} planName={ctx.plan?.name ?? "Gratuito"} unread={count ?? 0}
        isStaff={(ctx.profile?.platform_role ?? "user") !== "user"} signOutAction={doSignOut} />
      <main className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
