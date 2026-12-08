import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { Bell } from "lucide-react";
import { getContext } from "@/lib/auth";
import { Card, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Notificações" };

async function markAllRead() {
  "use server";
  const ctx = await getContext();
  await ctx.supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", ctx.user.id).is("read_at", null);
  revalidatePath("/app", "layout");
}

export default async function NotificationsPage() {
  const ctx = await getContext();
  const { data } = await ctx.supabase.from("notifications").select("id, kind, title, body, link, read_at, created_at").order("created_at", { ascending: false }).limit(100);
  const items = (data ?? []) as { id: string; kind: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string }[];
  return (
    <>
      <PageHeader title="Notificações" description="Alertas de manutenção preventiva. Ajuste canais e antecedência em Configurações."
        actions={items.some((i) => !i.read_at) ? <form action={markAllRead}><button className={buttonClass("secondary")}>Marcar todas como lidas</button></form> : undefined} />
      {items.length === 0 ? (
        <EmptyState icon={<Bell className="size-6" />} title="Nenhuma notificação" description="Você será avisado 30, 20, 15, 7 e 1 dia antes, no dia do vencimento e quando estiver perto da quilometragem limite." />
      ) : (
        <Card className="divide-y divide-slate-100">
          {items.map((n) => (
            <Link key={n.id} href={`/app/notificacoes/abrir?id=${n.id}`} prefetch={false} className={`flex gap-3 p-4 hover:bg-slate-50 ${n.read_at ? "" : "bg-brand-50/40"}`}>
              <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : n.kind === "maintenance_overdue" ? "bg-status-overdue" : "bg-brand-600"}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{n.title}</span><span className="num text-xs text-slate-500">{formatDate(n.created_at)}</span></div>
                <p className="mt-0.5 text-sm text-slate-600">{n.body}</p>
              </div>
            </Link>
          ))}
        </Card>
      )}
    </>
  );
}
