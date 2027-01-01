import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { fetchPage } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { APPOINTMENT_STATUS_LABEL } from "@/lib/labels";
import { formatDateTime, formatKm, formatPlate, isoToBrasiliaLocal, vehicleLabel } from "@/lib/format";
import type { AppointmentStatus, VehicleType } from "@/lib/types";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { MessageSquare } from "lucide-react";
import { startConversation } from "@/app/app/chat/actions";
import { PhotoStrip } from "@/components/workshop/PhotoStrip";
import { ProposeTimeForm } from "@/components/workshop/ProposeTimeForm";
import { workshopFileLinks } from "@/lib/workshop-files";
import { hasOpeningHours, minutesLabel } from "@/lib/workshop-hours";
import { respondAppointment } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Agenda da oficina" };

interface Appt {
  id: string; status: AppointmentStatus; requested_start: string; confirmed_start: string | null; description: string | null;
  contact_name: string | null; contact_phone: string | null; response_note: string | null; catalog_ids: string[]; service_ids: string[]; duration_minutes: number; appointment_photos: { path: string }[];
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; vehicle_type: VehicleType; current_km: number } | null;
}

const PAGE = 100;

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ ver?: string; p?: string }> }) {
  const { ver, p } = single(await searchParams);
  const w = await requireWorkshop();
  const past = ver === "historico";
  const [found, { data: catalog }, { data: services }] = await Promise.all([
    fetchPage<Appt>(p, PAGE, (from, to) => {
      const q = w.supabase.from("appointments")
        .select("id, status, requested_start, confirmed_start, description, contact_name, contact_phone, response_note, catalog_ids, service_ids, duration_minutes, appointment_photos(path), vehicles(make_name, model_name, model_year, plate, vehicle_type, current_km)", { count: "exact" })
        .eq("workshop_id", w.workshop.id);
      return q.in("status", past ? ["declined", "canceled", "completed", "no_show"] : ["requested", "reschedule_proposed", "confirmed"])
        .order("requested_start", { ascending: !past }).order("id").range(from, to).returns<Appt[]>();
    }),
    w.supabase.from("maintenance_catalog").select("id, name"),
    w.supabase.from("workshop_services").select("id, name").eq("workshop_id", w.workshop.id)]);
  const list = found.rows;
  const names = new Map(((catalog ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));

  const svc = new Map(((services ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const urls = await workshopFileLinks(w.supabase, list.flatMap((a) => a.appointment_photos.map((p) => p.path)));

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Agenda" description="Horários em horário de Brasília."
        actions={<LinkButton variant="secondary" href={past ? "/app/oficina/agenda" : "/app/oficina/agenda?ver=historico"}>{past ? "Ver pendentes" : "Ver histórico"}</LinkButton>} />
      {!past && !hasOpeningHours(w.workshop.opening_hours) && <div className="mb-5"><Notice tone="info">Cadastre os horários de funcionamento em <Link className="font-semibold underline" href="/app/oficina/perfil#horarios">Dados da oficina</Link> para o cliente escolher só horários com vaga.</Notice></div>}
      {list.length === 0 ? <EmptyState icon={<CalendarClock className="size-6" />} title={past ? "Sem histórico de agendamentos" : "Nenhum agendamento pendente"}
        description={w.workshop.status === "approved" ? "Os pedidos dos clientes aparecem aqui." : "Sua oficina precisa ser aprovada para receber agendamentos."} /> : (
        <div className="space-y-4">
          {list.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  {a.vehicles && <VehicleTypeIcon type={a.vehicles.vehicle_type} />}
                  <div className="min-w-0">
                    <div className="font-semibold">{a.vehicles ? vehicleLabel(a.vehicles) : "Veículo"} <span className="num text-sm font-normal text-slate-500">{formatPlate(a.vehicles?.plate)} · {formatKm(a.vehicles?.current_km)}</span></div>
                    <div className="text-sm text-slate-600">{a.contact_name ?? "Cliente"}{a.contact_phone && <> · <a className="num text-brand-700 underline" href={`tel:${a.contact_phone}`}>{a.contact_phone}</a></>}</div>
                  </div>
                </div>
                <div className="text-right">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{APPOINTMENT_STATUS_LABEL[a.status]}</span>
                  <div className="num mt-1 text-sm">{formatDateTime(a.confirmed_start ?? a.requested_start)}</div>
                  {a.status === "reschedule_proposed" && <div className="text-xs text-slate-500">pedido original: <span className="num">{formatDateTime(a.requested_start)}</span></div>}
                </div>
              </div>
              {a.service_ids.length > 0 && <p className="mt-3 text-sm"><span className="text-slate-500">Pediu:</span> {a.service_ids.map((c) => svc.get(c) ?? "Serviço").join(", ")} <span className="num text-slate-500">({minutesLabel(a.duration_minutes)})</span></p>}
              {a.catalog_ids.length > 0 && <p className="mt-3 text-sm"><span className="text-slate-500">Itens do plano:</span> {a.catalog_ids.map((c) => names.get(c) ?? "—").join(", ")}</p>}
              {a.description && <p className="mt-1 text-sm"><span className="text-slate-500">Relato do cliente:</span> {a.description}</p>}
              {a.appointment_photos.length > 0 && <div className="mt-3"><PhotoStrip photos={a.appointment_photos.map((p) => p.path)} urls={urls} label="Foto do problema" /></div>}
              {!past && <form action={startConversation} className="mt-3"><input type="hidden" name="appointment" value={a.id} /><input type="hidden" name="side" value="workshop" /><button className={buttonClass("secondary")}><MessageSquare className="size-4" aria-hidden /> Conversar com o cliente</button></form>}
              {a.response_note && <p className="mt-1 text-sm"><span className="text-slate-500">Sua observação:</span> {a.response_note}</p>}

              {a.status === "requested" && (
                <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 md:grid-cols-3">
                  <ActionForm action={respondAppointment} submitLabel="Confirmar horário" pendingText="Confirmando…">
                    <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="confirm" />
                  </ActionForm>
                  <ProposeTimeForm id={a.id} hours={w.workshop.opening_hours} minutes={a.duration_minutes} />
                  <ActionForm action={respondAppointment} submitLabel="Recusar" variant="danger">
                    <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="decline" />
                    <Field label="Motivo" htmlFor={`d-${a.id}`}><Input id={`d-${a.id}`} name="note" required /></Field>
                  </ActionForm>
                </div>
              )}
              {a.status === "confirmed" && (
                <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-slate-200 pt-4">
                  <LinkButton href={`/app/oficina/os/nova?agendamento=${a.id}`}>Receber veículo e abrir OS</LinkButton>
                  <ConfirmForm action={respondAppointment} fields={{ id: a.id, action: "no_show" }} variant="secondary" label="Não compareceu" confirm="Registrar falta"
                    question="O agendamento é encerrado e o cliente vê que não compareceu. Não dá para desfazer." />
                  <CancelBox id={a.id} />
                </div>
              )}
              {a.status === "reschedule_proposed" && (
                <div className="mt-4 border-t border-slate-200 pt-3">
                  <p className="text-sm text-slate-600">Aguardando o cliente aceitar o novo horário.</p>
                  <details>
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-700">Propor outro horário</summary>
                    <div className="mt-2 max-w-md"><p className="mb-3 text-sm text-slate-600">O horário anterior é liberado e o cliente recebe um aviso.</p>
                      <ProposeTimeForm id={a.id} hours={w.workshop.opening_hours} minutes={a.duration_minutes} current={a.confirmed_start ? isoToBrasiliaLocal(a.confirmed_start) : ""} /></div>
                  </details>
                  <CancelBox id={a.id} />
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/agenda", { ver: past ? "historico" : undefined }, n)} />
    </>
  );
}

function CancelBox({ id }: { id: string }) {
  return (
    <details className="basis-full">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-status-overdue-ink">Cancelar agendamento</summary>
      <ActionForm action={respondAppointment} submitLabel="Cancelar agendamento" pendingText="Cancelando…" variant="danger" className="mt-2 max-w-md">
        <input type="hidden" name="id" value={id} /><input type="hidden" name="action" value="cancel" />
        <Field name="note" label="Motivo" htmlFor={`c-${id}`} hint="O cliente recebe este motivo." required><Input id={`c-${id}`} name="note" required minLength={5} maxLength={1000} /></Field>
      </ActionForm>
    </details>
  );
}
