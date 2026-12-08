import type { Metadata } from "next";
import { CalendarClock } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { APPOINTMENT_STATUS_LABEL } from "@/lib/labels";
import { formatDateTime, formatKm, formatPlate, vehicleLabel } from "@/lib/format";
import type { AppointmentStatus, VehicleType } from "@/lib/types";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { respondAppointment } from "../actions";

export const metadata: Metadata = { title: "Agenda da oficina" };

interface Appt {
  id: string; status: AppointmentStatus; requested_start: string; confirmed_start: string | null; description: string | null;
  contact_name: string | null; contact_phone: string | null; response_note: string | null; catalog_ids: string[];
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; vehicle_type: VehicleType; current_km: number } | null;
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  const w = await requireWorkshop();
  const past = ver === "historico";
  let q = w.supabase.from("appointments")
    .select("id, status, requested_start, confirmed_start, description, contact_name, contact_phone, response_note, catalog_ids, vehicles(make_name, model_name, model_year, plate, vehicle_type, current_km)")
    .eq("workshop_id", w.workshop.id);
  q = past ? q.in("status", ["declined", "canceled", "completed", "no_show"]).order("requested_start", { ascending: false }).limit(100)
    : q.in("status", ["requested", "reschedule_proposed", "confirmed"]).order("requested_start");
  const [{ data }, { data: catalog }] = await Promise.all([q, w.supabase.from("maintenance_catalog").select("id, name")]);
  const list = (data ?? []) as unknown as Appt[];
  const names = new Map(((catalog ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Agenda" description="Horários em horário de Brasília."
        actions={<LinkButton variant="secondary" href={past ? "/app/oficina/agenda" : "/app/oficina/agenda?ver=historico"}>{past ? "Ver pendentes" : "Ver histórico"}</LinkButton>} />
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
              {a.catalog_ids.length > 0 && <p className="mt-3 text-sm"><span className="text-slate-500">Serviços:</span> {a.catalog_ids.map((c) => names.get(c) ?? "—").join(", ")}</p>}
              {a.description && <p className="mt-1 text-sm"><span className="text-slate-500">Relato do cliente:</span> {a.description}</p>}
              {a.response_note && <p className="mt-1 text-sm"><span className="text-slate-500">Sua observação:</span> {a.response_note}</p>}

              {a.status === "requested" && (
                <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 md:grid-cols-3">
                  <ActionForm action={respondAppointment} submitLabel="Confirmar horário" pendingText="Confirmando…">
                    <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="confirm" />
                  </ActionForm>
                  <ActionForm action={respondAppointment} submitLabel="Propor outro horário" variant="secondary">
                    <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="propose" />
                    <Field label="Novo horário" htmlFor={`p-${a.id}`}><Input id={`p-${a.id}`} type="datetime-local" name="proposed_start" required /></Field>
                    <Field label="Observação" htmlFor={`pn-${a.id}`}><Input id={`pn-${a.id}`} name="note" /></Field>
                  </ActionForm>
                  <ActionForm action={respondAppointment} submitLabel="Recusar" variant="danger">
                    <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="decline" />
                    <Field label="Motivo" htmlFor={`d-${a.id}`}><Input id={`d-${a.id}`} name="note" required /></Field>
                  </ActionForm>
                </div>
              )}
              {a.status === "confirmed" && (
                <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-slate-100 pt-4">
                  <LinkButton href={`/app/oficina/os/nova?agendamento=${a.id}`}>Receber veículo e abrir OS</LinkButton>
                  <ActionForm action={respondAppointment} submitLabel="Não compareceu" variant="secondary">
                    <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="no_show" />
                  </ActionForm>
                  <ActionForm action={respondAppointment} submitLabel="Cancelar agendamento" variant="danger" className="min-w-64">
                    <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="cancel" />
                    <Field label="Motivo" htmlFor={`c-${a.id}`}><Input id={`c-${a.id}`} name="note" required /></Field>
                  </ActionForm>
                </div>
              )}
              {a.status === "reschedule_proposed" && <p className="mt-3 text-sm text-slate-600">Aguardando o cliente aceitar o novo horário.</p>}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
