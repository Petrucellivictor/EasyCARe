import type { Metadata } from "next";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { AnnouncementForm } from "@/components/fleet/AnnouncementForm";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { SEGMENT_LABEL, type Segment } from "@/lib/fleet/announcements";
import { integrations } from "@/lib/env";
import { formatDateTime, formatNumber } from "@/lib/format";
import { compose } from "./actions";

export const metadata: Metadata = { title: "Notificações" };
const statsSchema = z.object({
  channels: z.array(z.object({ channel: z.enum(["email", "push"]), sent: z.number(), failed: z.number(), skipped: z.number(), pending: z.number() })),
  errors: z.array(z.object({ channel: z.enum(["email", "push"]), message: z.string(), total: z.number(), last_at: z.string() })),
});
const CHANNEL = { email: "E-mail", push: "Push" } as const;

export default async function AdminNotificationsPage() {
  const ctx = await requireStaff(["admin", "support"]);
  const [hist, plansRes, statsRes] = await Promise.all([
    ctx.supabase.from("platform_announcements").select("id, title, body, link, segment, plan_code, recipients, sent_at, profiles:created_by(full_name)").order("sent_at", { ascending: false }).limit(30),
    ctx.supabase.from("subscription_plans").select("code, name").eq("is_active", true).order("sort_order"),
    ctx.supabase.rpc("admin_delivery_stats", { p_days: 30 }),
  ]);
  const plans = (plansRes.data ?? []) as { code: string; name: string }[];
  const history = (hist.data ?? []) as unknown as { id: string; title: string; body: string; link: string | null; segment: Segment; plan_code: string | null; recipients: number; sent_at: string; profiles: { full_name: string | null } | null }[];
  const stats = statsSchema.safeParse(statsRes.data);
  return (
    <>
      <PageHeader title="Notificações" description="Comunicados dentro do app e a saúde dos envios automáticos por e-mail e push." />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6"><h2 className="text-[22px] font-bold">Novo comunicado</h2><p className="mt-1 mb-5 text-[15px] text-slate-600">Aparece só em Alertas, dentro do app. Não sai por e-mail nem push.</p><AnnouncementForm action={compose} plans={plans} /></Card>
        <Card className="p-5 sm:p-6">
          <h2 className="text-[22px] font-bold">Envios automáticos</h2><p className="mt-1 text-[15px] text-slate-600">Últimos 30 dias.</p>
          {!integrations.email && <p className="mt-3 text-sm text-status-urgent-ink">O e-mail ainda não está configurado neste ambiente.</p>}
          {!integrations.push && <p className="mt-1 text-sm text-status-urgent-ink">O push ainda não está configurado neste ambiente.</p>}
          {!stats.success ? <div className="mt-4"><Notice tone="error">Não foi possível carregar os envios.</Notice></div> : stats.data.channels.length === 0 ? <p className="mt-4 text-[15px] text-slate-600">Nenhum envio no período.</p> : (
            <table className="mt-4 w-full text-sm"><thead><tr className="border-b border-slate-200 text-[13px] text-slate-600"><th className="py-2 text-left font-medium">Canal</th>{["Enviados", "Falharam", "Pulados", "Na fila"].map((t) => <th key={t} className="py-2 text-right font-medium">{t}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-200">{stats.data.channels.map((c) => <tr key={c.channel}><td className="py-3 font-semibold">{CHANNEL[c.channel]}</td><td className="num text-right">{formatNumber(c.sent)}</td><td className={`num text-right ${c.failed ? "font-semibold text-status-overdue-ink" : ""}`}>{formatNumber(c.failed)}</td><td className="num text-right">{formatNumber(c.skipped)}</td><td className="num text-right">{formatNumber(c.pending)}</td></tr>)}</tbody></table>
          )}
          {stats.success && stats.data.errors.length > 0 && <><h3 className="mt-6 text-sm font-bold">Motivos das falhas</h3><ul className="mt-1 divide-y divide-slate-200 text-sm">{stats.data.errors.map((e, i) => <li key={i} className="flex justify-between gap-4 py-2.5"><span className="min-w-0 break-words text-slate-600">{CHANNEL[e.channel]}: {e.message}</span><span className="shrink-0 text-right"><span className="num font-semibold">{e.total}</span><span className="block text-[13px] text-slate-600">{formatDateTime(e.last_at)}</span></span></li>)}</ul></>}
        </Card>
      </div>
      <Card className="mt-6 p-5 sm:p-6">
        <h2 className="text-[22px] font-bold">Comunicados enviados</h2>
        {hist.error ? <div className="mt-3"><Notice tone="error">Não foi possível carregar o histórico.</Notice></div> : history.length === 0 ? <p className="mt-2 text-[15px] text-slate-600">Nenhum comunicado enviado.</p> : (
          <ul className="mt-2 divide-y divide-slate-200">{history.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4"><div className="min-w-0 flex-1 basis-72"><p className="font-semibold break-words">{a.title}</p><p className="mt-0.5 line-clamp-2 text-[15px] text-slate-600">{a.body}</p>{a.link && <p className="num mt-1 text-[13px] text-slate-600">{a.link}</p>}</div>
              <div className="text-[15px] text-slate-600 sm:text-right"><p>{SEGMENT_LABEL[a.segment]}{a.plan_code ? `: ${plans.find((p) => p.code === a.plan_code)?.name ?? a.plan_code}` : ""}</p><p><span className="num">{formatNumber(a.recipients)}</span> destinatários · {formatDateTime(a.sent_at)}</p><p>{a.profiles?.full_name ?? "Equipe"}</p></div></li>
          ))}</ul>
        )}
      </Card>
    </>
  );
}
