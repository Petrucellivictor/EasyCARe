import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, ClipboardList, Hourglass, Star } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, Notice, PageHeader, Stat, buttonClass } from "@/components/ui/primitives";
import { APPOINTMENT_STATUS_LABEL, SO_STATUS_LABEL, WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { formatDateTime, formatPlate, vehicleLabel } from "@/lib/format";
import type { AppointmentStatus, ServiceOrderStatus } from "@/lib/types";
import { switchWorkshop } from "./actions";

export const metadata: Metadata = { title: "Painel da oficina" };

const OPEN: ServiceOrderStatus[] = ["scheduled", "awaiting_dropoff", "received", "diagnosing", "awaiting_approval", "awaiting_parts", "in_service", "testing", "completed", "ready_for_pickup"];
type V = { make_name: string; model_name: string; model_year: number | null; plate: string | null } | null;

export default async function WorkshopHome({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  const { nova } = await searchParams;
  const w = await requireWorkshop();
  const [{ data: appts }, { data: orders }, { data: ratings }] = await Promise.all([
    w.supabase.from("appointments").select("id, status, requested_start, confirmed_start, contact_name, vehicles(make_name, model_name, model_year, plate)")
      .eq("workshop_id", w.workshop.id).in("status", ["requested", "reschedule_proposed", "confirmed"]).order("requested_start").limit(20),
    w.supabase.from("service_orders").select("id, number, status, created_at, vehicles(make_name, model_name, model_year, plate)")
      .eq("workshop_id", w.workshop.id).in("status", OPEN).order("created_at", { ascending: false }).limit(20),
    w.supabase.rpc("workshop_ratings"),
  ]);
  const apList = (appts ?? []) as unknown as { id: string; status: AppointmentStatus; requested_start: string; confirmed_start: string | null; contact_name: string | null; vehicles: V }[];
  const soList = (orders ?? []) as unknown as { id: string; number: number; status: ServiceOrderStatus; created_at: string; vehicles: V }[];
  const rating = ((ratings ?? []) as { workshop_id: string; avg_rating: number; review_count: number }[]).find((r) => r.workshop_id === w.workshop.id);
  const requested = apList.filter((a) => a.status === "requested").length;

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

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Pedidos de agendamento" value={requested} icon={<CalendarClock className="size-4" />} tone="bg-brand-50 text-brand-700" />
        <Stat label="OS em aberto" value={soList.length} icon={<ClipboardList className="size-4" />} />
        <Stat label="Aguardando aprovação" value={soList.filter((s) => s.status === "awaiting_approval").length} icon={<Hourglass className="size-4" />} tone="bg-amber-50 text-amber-700" />
        <Stat label="Avaliação média" value={rating ? `${rating.avg_rating} ★` : "—"} hint={rating ? `${rating.review_count} avaliação(ões)` : "Sem avaliações ainda"} icon={<Star className="size-4" />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Próximos agendamentos</h2><Link href="/app/oficina/agenda" className="text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Ver agenda</Link></div>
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
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Ordens de serviço em aberto</h2><Link href="/app/oficina/os" className="text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Ver todas</Link></div>
          {soList.length === 0 ? <EmptyState title="Nenhuma OS em aberto" /> : (
            <ul className="divide-y divide-slate-200 text-sm">
              {soList.slice(0, 8).map((s) => (
                <li key={s.id}>
                  <Link href={`/app/oficina/os/${s.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:bg-slate-50">
                    <span className="min-w-0 truncate"><span className="num font-semibold">#{s.number}</span> · {s.vehicles ? vehicleLabel(s.vehicles) : "Veículo"}</span>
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
