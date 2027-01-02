import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, MessageSquare, Phone } from "lucide-react";
import { fetchPage } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import { requireWorkshop } from "@/lib/workshop";
import { EmptyState, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { APPOINTMENT_STATUS_LABEL } from "@/lib/labels";
import { formatDateTime, isoDay, isoToBrasiliaLocal, plural, todayIso, vehicleLabel } from "@/lib/format";
import type { AppointmentStatus, VehicleType } from "@/lib/types";
import { Tabs } from "@/components/ui/Tabs";
import { ScrollNav } from "@/components/ui/ScrollNav";
import { Plate } from "@/components/vehicle/Plate";
import { Fold } from "@/components/workshop/Fold";
import { dayTitle, hourOf } from "@/components/workshop/order-stage";
import { mustData } from "@/lib/db-result";
import { startConversation } from "@/app/app/chat/actions";
import { PhotoStrip } from "@/components/workshop/PhotoStrip";
import { ProposeTimeForm } from "@/components/workshop/ProposeTimeForm";
import { workshopFileLinks } from "@/lib/workshop-files";
import { hasOpeningHours, minutesLabel } from "@/lib/workshop-hours";
import { respondAppointment } from "../actions";
import { single } from "@/lib/search-params";

import { formatUsage } from "@/lib/usage";

export const metadata: Metadata = { title: "Agenda da oficina" };

interface Appt {
  id: string; status: AppointmentStatus; booked_by_workshop: boolean; requested_start: string; confirmed_start: string | null; description: string | null;
  contact_name: string | null; contact_phone: string | null; response_note: string | null; catalog_ids: string[]; service_ids: string[]; duration_minutes: number; appointment_photos: { path: string }[];
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType; current_km: number } | null;
}

const PAGE = 100;
const startOf = (a: Appt) => a.confirmed_start ?? a.requested_start;
const DOT: Record<AppointmentStatus, string> = {
  requested: "bg-status-soon", reschedule_proposed: "bg-slate-400", confirmed: "bg-status-scheduled", completed: "bg-status-ok",
  declined: "bg-slate-400", canceled: "bg-slate-400", no_show: "bg-slate-400",
};
const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ ver?: string; p?: string; marcado?: string }> }) {
  const { ver, p, marcado } = single(await searchParams);
  const w = await requireWorkshop();
  const past = ver === "historico";
  const [found, catalogRes, serviceRes] = await Promise.all([
    fetchPage<Appt>(p, PAGE, (from, to) => {
      const q = w.supabase.from("appointments")
        .select("id, status, booked_by_workshop, requested_start, confirmed_start, description, contact_name, contact_phone, response_note, catalog_ids, service_ids, duration_minutes, appointment_photos(path), vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type, current_km)", { count: "exact" })
        .eq("workshop_id", w.workshop.id);
      return q.in("status", past ? ["declined", "canceled", "completed", "no_show"] : ["requested", "reschedule_proposed", "confirmed"])
        .order("requested_start", { ascending: !past }).order("id").range(from, to).returns<Appt[]>();
    }),
    w.supabase.from("maintenance_catalog").select("id, name"),
    w.supabase.from("workshop_services").select("id, name").eq("workshop_id", w.workshop.id)]);
  const today = todayIso();
  const list = [...found.rows].sort((a, b) => (Date.parse(startOf(a)) - Date.parse(startOf(b))) * (past ? -1 : 1));
  const names = new Map((mustData(catalogRes, "itens de manutenção") as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const svc = new Map((mustData(serviceRes, "serviços da oficina") as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const urls = await workshopFileLinks(w.supabase, list.flatMap((a) => a.appointment_photos.map((p) => p.path)));
  const days = new Map<string, number>();
  for (const a of list) { const d = isoDay(startOf(a)) ?? today; days.set(d, (days.get(d) ?? 0) + 1); }

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Agenda" description="Horários em horário de Brasília."
        actions={w.workshop.status === "approved" && <LinkButton href="/app/oficina/agenda/novo">Marcar horário</LinkButton>} />
      {marcado && <div className="mb-5" role="status"><Notice tone="success">Horário marcado e confirmado.</Notice></div>}
      <Tabs label="Período da agenda" active={past ? "historico" : "pendentes"} items={[
        { key: "pendentes", href: "/app/oficina/agenda", label: "Próximos", count: past ? null : found.total },
        { key: "historico", href: "/app/oficina/agenda?ver=historico", label: "Histórico" },
      ]} />
      {!past && !hasOpeningHours(w.workshop.opening_hours) && <div className="mb-5"><Notice tone="info">Cadastre os horários de funcionamento em <Link className="font-semibold underline" href="/app/oficina/perfil#horarios">Dados da oficina</Link> para o cliente escolher só horários com vaga.</Notice></div>}
      {!past && days.size > 1 && (
        <ScrollNav label="Dias com agendamento" className="-mx-4 mb-5 px-4 py-1 sm:mx-0 sm:px-0">
          <ul className="flex min-w-max gap-2">
            {[...days].map(([d, n]) => (
              <li key={d}><a href={`#dia-${d}`} aria-label={`${dayTitle(d, today)}, ${n} ${plural(n, "horário", "horários")}`} className={`flex min-h-16 w-16 flex-col items-center justify-center rounded-[10px] border bg-panel text-[13px] text-slate-600 hover:border-brand-400 ${d === today ? "border-accent-500" : "border-slate-200"}`}>
                <span>{d === today ? "hoje" : WEEKDAY.format(new Date(`${d}T12:00:00Z`)).replace(".", "")}</span><span className="num text-[22px] leading-6 font-bold text-ink">{Number(d.slice(8))}</span><span className="num">{n}</span></a></li>
            ))}
          </ul>
        </ScrollNav>
      )}
      {list.length === 0 ? <EmptyState icon={<CalendarClock />} title={past ? "Sem histórico de agendamentos" : "Nenhum agendamento pendente"}
        description={past ? "Horários atendidos, recusados ou cancelados ficam guardados aqui." : w.workshop.status === "approved" ? "Os pedidos feitos pelo app aparecem aqui. Quem liga ou passa na oficina, você marca em Marcar horário." : "Sua oficina precisa ser aprovada para receber agendamentos."}
        action={past ? undefined : <LinkButton variant="secondary" href="/app/oficina/perfil#horarios">Conferir horários de funcionamento</LinkButton>} /> : (
        // Uma lista só: o dia entra como título dentro da linha, para o aviso de sucesso não sumir quando o horário muda de dia.
        <ul className="card overflow-hidden">
          {list.map((a, i) => {
            const day = isoDay(startOf(a)) ?? today;
            const opens = i === 0 || (isoDay(startOf(list[i - 1])) ?? today) !== day;
            const asked = a.service_ids.map((c) => svc.get(c) ?? "Serviço").join(", ");
            return (
              <li key={a.id} className={i > 0 ? "border-t border-slate-200" : ""}>
                {opens && <h2 id={`dia-${day}`} className={`scroll-mt-20 border-b border-slate-200 bg-slate-50 px-4 py-3 text-[19px] font-bold sm:px-6 ${i > 0 ? "border-t-0" : ""}`}>{dayTitle(day, today)}{!past && day < today && <span className="ml-2 font-sans text-[15px] font-semibold text-status-overdue-ink">já passou</span>}</h2>}
                <div className="grid gap-x-5 gap-y-2 px-4 py-4 sm:grid-cols-[72px_minmax(0,1fr)] sm:px-6">
                  <p className="num flex items-baseline gap-3 text-[26px] leading-8 font-bold sm:block">{hourOf(startOf(a))}{a.service_ids.length > 0 && <span className="text-[15px] font-medium text-slate-600 sm:block sm:leading-5">{minutesLabel(a.duration_minutes)}</span>}</p>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="min-w-0">
                        <p className="font-display text-lg leading-8 font-semibold">{a.vehicles ? vehicleLabel(a.vehicles) : "Veículo"}</p>
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-slate-600"><Plate plate={a.vehicles?.plate} hull={a.vehicles?.hull_registration} type={a.vehicles?.vehicle_type} size="sm" />{a.vehicles && <span className="num">{formatUsage(a.vehicles.current_km, a.vehicles.vehicle_type)}</span>}<span>{a.contact_name ?? "Cliente"}{a.booked_by_workshop && ", sem o app"}</span>
                          {a.contact_phone && <a className="num link inline-flex min-h-11 items-center gap-1.5" href={`tel:${a.contact_phone}`}><Phone className="size-4" aria-hidden />{a.contact_phone}</a>}</p>
                      </div>
                      <p className="inline-flex items-center gap-2 text-[15px] leading-8 font-medium"><span aria-hidden className={`size-2.5 rounded-full ${DOT[a.status]}`} />{APPOINTMENT_STATUS_LABEL[a.status]}</p>
                    </div>
                    {a.status === "reschedule_proposed" && <p className="mt-1 text-[15px] text-slate-600">Pedido original: <span className="num">{formatDateTime(a.requested_start)}</span></p>}
                    <div className="mt-2 max-w-2xl space-y-1 text-[15px]">
                      {asked && <p><span className="text-slate-600">Pediu:</span> {asked}</p>}
                      {a.catalog_ids.length > 0 && <p><span className="text-slate-600">Itens do plano:</span> {a.catalog_ids.map((c) => names.get(c) ?? "item do plano").join(", ")}</p>}
                      {a.description && <p><span className="text-slate-600">{a.booked_by_workshop ? "Anotação:" : "Relato do cliente:"}</span> {a.description}</p>}
                      {a.response_note && <p><span className="text-slate-600">Sua observação:</span> {a.response_note}</p>}
                    </div>
                    {a.appointment_photos.length > 0 && <div className="mt-3"><PhotoStrip photos={a.appointment_photos.map((p) => p.path)} urls={urls} label="Foto do problema" /></div>}

                    {a.status === "reschedule_proposed" && <p className="mt-2 text-[15px] font-medium">Aguardando o cliente aceitar o novo horário.</p>}
                    {!past && (
                      <div className="mt-3 flex flex-wrap items-start gap-2">
                        {a.status === "requested" && (
                          <ActionForm action={respondAppointment} submitLabel="Confirmar horário" pendingText="Confirmando…">
                            <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="confirm" />
                          </ActionForm>
                        )}
                        {a.status === "confirmed" && <>
                          <LinkButton variant={day <= today ? "primary" : "secondary"} href={`/app/oficina/os/nova?agendamento=${a.id}`}>Receber veículo e abrir OS</LinkButton>
                          <ConfirmForm action={respondAppointment} fields={{ id: a.id, action: "no_show" }} variant="secondary" label="Não compareceu" confirm="Registrar falta"
                            question={a.booked_by_workshop ? "O agendamento é encerrado como falta. Não dá para desfazer." : "O agendamento é encerrado e o cliente vê que não compareceu. Não dá para desfazer."} /></>}
                        {!a.booked_by_workshop && <form action={startConversation}><input type="hidden" name="appointment" value={a.id} /><input type="hidden" name="side" value="workshop" /><button className={buttonClass("ghost", "max-sm:px-0! sm:px-3!")}><MessageSquare className="size-4" aria-hidden /> Conversar com o cliente</button></form>}
                    {a.status === "requested" && (
                      <Fold label="Propor outro horário ou recusar" className="open:basis-full" summaryClassName="sm:px-3">
                        <div className="grid max-w-3xl gap-x-8 gap-y-6 pt-2 pb-1 md:grid-cols-2">
                          <ProposeTimeForm id={a.id} hours={w.workshop.opening_hours} minutes={a.duration_minutes} />
                          <ActionForm action={respondAppointment} submitLabel="Recusar" variant="danger">
                            <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="decline" />
                            <Field label="Motivo" htmlFor={`d-${a.id}`}><Input id={`d-${a.id}`} name="note" required /></Field>
                          </ActionForm>
                        </div>
                      </Fold>
                    )}
                    {a.status === "reschedule_proposed" && (
                      <Fold label="Propor outro horário" className="open:basis-full" summaryClassName="sm:px-3">
                        <div className="max-w-md pt-1 pb-2"><p className="mb-3 text-[15px] text-slate-600">O horário anterior é liberado e o cliente recebe um aviso.</p>
                          <ProposeTimeForm id={a.id} hours={w.workshop.opening_hours} minutes={a.duration_minutes} current={a.confirmed_start ? isoToBrasiliaLocal(a.confirmed_start) : ""} /></div>
                      </Fold>
                    )}
                    {(a.status === "confirmed" || a.status === "reschedule_proposed") && <CancelBox id={a.id} told={!a.booked_by_workshop} />}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/agenda", { ver: past ? "historico" : undefined }, n)} />
    </>
  );
}

function CancelBox({ id, told }: { id: string; told: boolean }) {
  return (
    <Fold label="Cancelar agendamento" tone="danger" className="open:basis-full" summaryClassName="sm:px-3">
      <ActionForm action={respondAppointment} submitLabel="Cancelar agendamento" pendingText="Cancelando…" variant="danger" className="mt-2 max-w-md">
        <input type="hidden" name="id" value={id} /><input type="hidden" name="action" value="cancel" />
        <Field name="note" label="Motivo" htmlFor={`c-${id}`} hint={told ? "O cliente recebe este motivo." : "Fica no histórico. Este cliente não usa o app: avise por telefone."} required><Input id={`c-${id}`} name="note" required minLength={5} maxLength={1000} /></Field>
      </ActionForm>
    </Fold>
  );
}
