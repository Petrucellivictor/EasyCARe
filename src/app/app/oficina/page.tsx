import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, ClipboardList, Hourglass, Star } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, Notice, PageHeader, Stat, buttonClass } from "@/components/ui/primitives";
import { APPOINTMENT_STATUS_LABEL, SO_STATUS_LABEL, WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, formatDateTime, formatPlate, plural, todayIso, vehicleLabel } from "@/lib/format";
import { vehicleName } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
import type { AppointmentStatus, ServiceOrderStatus } from "@/lib/types";
import { switchWorkshop } from "./actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Painel da oficina" };

const OPEN: ServiceOrderStatus[] = ["scheduled", "awaiting_dropoff", "received", "diagnosing", "awaiting_approval", "awaiting_parts", "in_service", "testing", "completed", "ready_for_pickup"];
type V = { make_name: string; model_name: string; model_year: number | null; plate: string | null } | null;

export default async function WorkshopHome({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  const { nova } = single(await searchParams);
  const w = await requireWorkshop();
  const [{ data: appts }, { data: orders }, { data: ratings }, report] = await Promise.all([
    w.supabase.from("appointments").select("id, status, requested_start, confirmed_start, contact_name, vehicles(make_name, model_name, model_year, plate)")
      .eq("workshop_id", w.workshop.id).in("status", ["requested", "reschedule_proposed", "confirmed"]).order("requested_start").limit(20),
    w.supabase.from("service_orders").select("id, number, status, created_at, vehicles(make_name, model_name, model_year, plate)")
      .eq("workshop_id", w.workshop.id).in("status", OPEN).order("created_at", { ascending: false }).limit(20),
    w.supabase.rpc("workshop_ratings"),
    w.supabase.rpc("workshop_monthly_report", { p_ws: w.workshop.id, p_months: 12 }),
  ]);
  // Faturamento só para responsável/gerente (a função recusa os demais papéis).
  const months = report.error ? null : ((report.data ?? []) as { month: string; delivered: number; revenue_cents: number }[]);
  const cur = months?.at(-1);
  const prev = months?.at(-2);
  const delta = cur && prev && prev.revenue_cents > 0 ? Math.round(((cur.revenue_cents - prev.revenue_cents) / prev.revenue_cents) * 100) : null;
  const maxRev = Math.max(1, ...(months ?? []).map((m) => Number(m.revenue_cents)));
  const today = todayIso();
  const spDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
  const apList = (appts ?? []) as unknown as { id: string; status: AppointmentStatus; requested_start: string; confirmed_start: string | null; contact_name: string | null; vehicles: V }[];
  const soList = (orders ?? []) as unknown as { id: string; number: number; status: ServiceOrderStatus; created_at: string; vehicles: V }[];
  const rating = ((ratings ?? []) as { workshop_id: string; avg_rating: number; review_count: number }[]).find((r) => r.workshop_id === w.workshop.id);
  const requested = apList.filter((a) => a.status === "requested").length;
  const todayList = apList.filter((a) => a.status === "confirmed" && spDay.format(new Date(a.confirmed_start ?? a.requested_start)) === today);

  return (
    <>
      <PageHeader eyebrow="EasyCARe Oficina" title={w.workshop.name}
        description={<>Status do cadastro: <strong>{WORKSHOP_STATUS_LABEL[w.workshop.status]}</strong></>}
        actions={<LinkButton href="/app/oficina/os/nova">Abrir ordem de serviço</LinkButton>} />
      {nova && <div className="mb-4"><Notice tone="success">Cadastro enviado. Avisaremos quando a análise for concluída.</Notice></div>}
      {w.workshop.status === "pending" && <div className="mb-4"><Notice tone="warn">Sua oficina está em análise. Ela ainda não aparece na busca e não recebe agendamentos. Aproveite para cadastrar serviços e equipe.</Notice></div>}
      {w.workshop.status === "suspended" && <div className="mb-4"><Notice tone="error">Oficina suspensa pela equipe EasyCARe. Entre em contato com o suporte.</Notice></div>}
      {w.workshops.length > 1 && (
        <form action={switchWorkshop} className="mb-5 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">Trocar de oficina:</span>
          {w.workshops.filter((m) => m.workshop_id !== w.workshop.id).map((m) => (
            <button key={m.workshop_id} name="workshop_id" value={m.workshop_id} className={buttonClass("secondary")}>{m.workshops.name}</button>
          ))}
        </form>
      )}

      <div className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {months ? (
          <Link href="/app/oficina/relatorios" className="group block rounded-[22px] bg-brand-950 p-5 text-white ring-1 ring-white/[0.06] transition duration-300 hover:-translate-y-0.5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-[#9fb0c8]">Faturado em {cur ? new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${cur.month}T00:00:00Z`)) : "este mês"}</p>
                <p className="num mt-1 text-[30px] leading-none font-semibold">{formatBRL(Number(cur?.revenue_cents ?? 0))}</p>
                <p className="mt-1.5 text-sm text-[#9fb0c8]">{cur?.delivered ?? 0} {cur?.delivered === 1 ? "serviço entregue" : "serviços entregues"}</p>
              </div>
              {delta != null && <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${delta >= 0 ? "bg-[#2ec4b6]/15 text-[#2ec4b6]" : "bg-white/10 text-white/80"}`}>{delta >= 0 ? "+" : ""}{delta}% vs. mês anterior</span>}
            </div>
            <div className="mt-5 flex h-20 items-end gap-1.5" role="img" aria-label="Faturamento dos últimos 12 meses">
              {(months ?? []).map((m, k, arr) => (
                <span key={m.month} title={`${m.month.slice(5, 7)}/${m.month.slice(0, 4)}: ${formatBRL(Number(m.revenue_cents))}`}
                  className={`flex-1 origin-bottom rounded-[5px] ${k === arr.length - 1 ? "bg-[#2ec4b6]" : "bg-white/[0.16]"}`}
                  style={{ height: `${Math.max(4, Math.round((Number(m.revenue_cents) / maxRev) * 100))}%`, animation: `bar-rise .8s ${k * 40}ms var(--ease-out-soft) both` }} />
              ))}
            </div>
            <p className="mt-3 text-sm font-semibold text-[#7cc4f5] group-hover:underline">Ver relatórios</p>
          </Link>
        ) : (
          <div className="rounded-[22px] bg-brand-950 p-6 text-white"><p className="text-sm text-[#9fb0c8]">Faturamento</p><p className="mt-2 text-sm text-white/75">Visível para o responsável e gerentes da oficina.</p></div>
        )}
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-extrabold">Agenda de hoje</h2><Link href="/app/oficina/agenda" className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Agenda</Link></div>
          {todayList.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Nenhum horário confirmado para hoje.</p> : (
            <ul className="divide-y divide-slate-200">
              {todayList.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2.5">
                  <span className="num w-12 shrink-0 font-semibold">{new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(a.confirmed_start ?? a.requested_start))}</span>
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent-500" />
                  <div className="min-w-0"><div className="truncate font-semibold">{a.vehicles ? vehicleLabel(a.vehicles) : "Veículo"}</div><div className="truncate text-xs text-slate-500">{a.contact_name ?? "Cliente"} · <span className="num">{formatPlate(a.vehicles?.plate)}</span></div></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/app/oficina/solicitacoes?aba=pedidos" className="block rounded-[20px] transition duration-200 hover:-translate-y-0.5">
          <Stat label="Pedidos de agendamento" value={requested} hint={requested ? "Responder agora" : undefined} icon={<CalendarClock className="size-4" />} tone="bg-brand-50 text-brand-700" />
        </Link>
        <Stat label="OS em aberto" value={soList.length} icon={<ClipboardList className="size-4" />} />
        <Stat label="Aguardando aprovação" value={soList.filter((s) => s.status === "awaiting_approval").length} icon={<Hourglass className="size-4" />} tone="bg-accent-50 text-accent-700" />
        <Stat label="Avaliação média" value={rating ? `${rating.avg_rating} ★` : "—"} hint={rating ? `${rating.review_count} ${plural(rating.review_count, "avaliação", "avaliações")}` : "Sem avaliações ainda"} icon={<Star className="size-4" />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Próximos agendamentos</h2><Link href="/app/oficina/agenda" className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Ver agenda</Link></div>
          {apList.length === 0 ? <EmptyState title="Nenhum agendamento pendente" /> : (
            <ul className="divide-y divide-slate-200 text-sm">
              {apList.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{a.vehicles ? vehicleLabel(a.vehicles) : "Veículo"} <span className="num text-slate-500">{formatPlate(a.vehicles?.plate)}</span></div>
                    <div className="text-xs text-slate-500">{a.contact_name ?? "Cliente"} · <span className="num">{formatDateTime(a.confirmed_start ?? a.requested_start)}</span></div>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs">{APPOINTMENT_STATUS_LABEL[a.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Ordens de serviço em aberto</h2><Link href="/app/oficina/os" className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Ver todas</Link></div>
          {soList.length === 0 ? <EmptyState title="Nenhuma OS em aberto" /> : (
            <ul className="divide-y divide-slate-200 text-sm">
              {soList.slice(0, 8).map((s) => (
                <li key={s.id}>
                  <Link href={`/app/oficina/os/${s.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:bg-slate-50">
                    <span className="min-w-0 truncate"><span className="num font-semibold">#{s.number}</span> · {s.vehicles ? <VehicleName name={vehicleName(s.vehicles)} /> : "Veículo"}</span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs">{SO_STATUS_LABEL[s.status]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
