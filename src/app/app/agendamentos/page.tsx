import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { canLog, canManage, getContext } from "@/lib/auth";
import { blockedVehicles, READ_ONLY_ROLE, READ_ONLY_VEHICLE, readOnlyReason } from "@/lib/fleet/drivers";
import { mustData } from "@/lib/db-result";
import { Card, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { APPOINTMENT_STATUS_LABEL, GRANT_SCOPE_LABEL, SO_STATUS_LABEL } from "@/lib/labels";
import { formatDate, formatDateTime, plural } from "@/lib/format";
import { vehicleName } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
import type { AppointmentStatus, GrantScope, ServiceOrderStatus, WorkshopStatus } from "@/lib/types";
import { isSuspended } from "@/lib/workshop-status";
import { startConversation } from "@/app/app/chat/actions";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { PhotoStrip } from "@/components/workshop/PhotoStrip";
import { WarrantiesPanel } from "@/components/workshop/WarrantiesPanel";
import { workshopFileLinks } from "@/lib/workshop-files";
import { cancelMyAppointment, revokeGrant, updateMyAppointment } from "./actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Agendamentos e OS" };
type Shop = { name: string; status: WorkshopStatus };
type V = { make_name: string; model_name: string; model_year: number | null; plate: string | null } | null;

export default async function MyAppointmentsPage({ searchParams }: { searchParams: Promise<{ pedido?: string; fotos?: string; erro?: string }> }) {
  const { pedido, fotos, erro } = single(await searchParams);
  const ctx = await getContext();
  const vehicles = mustData(await ctx.supabase.from("vehicles").select("id").eq("org_id", ctx.org.id), "veículos da conta") as { id: string }[];
  const blocked = await blockedVehicles(ctx.supabase, ctx.org.id);
  const viewer = ctx.role === "viewer"; // um aviso no topo, em vez de um por agendamento
  const vehicleIds = vehicles.map((v) => v.id);
  const now = new Date().toISOString();
  const [apptRes, orderRes, grantRes, awaitingRes] = await Promise.all([
    ctx.supabase.from("appointments").select("id, status, vehicle_id, requested_by, requested_start, confirmed_start, response_note, appointment_photos(path), workshops(id, name, status), vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type)", { count: "exact" })
      .eq("org_id", ctx.org.id).order("requested_start", { ascending: false }).limit(50),
    vehicleIds.length ? ctx.supabase.from("service_orders").select("id, number, status, created_at, workshops(name, status), vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type)", { count: "exact" })
      .in("vehicle_id", vehicleIds).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [], error: null, count: 0 }),
    vehicleIds.length ? ctx.supabase.from("vehicle_access_grants").select("id, scope, expires_at, created_at, workshops(name), vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type)")
      .in("vehicle_id", vehicleIds).is("revoked_at", null).or(`expires_at.is.null,expires_at.gt.${now}`).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    // À parte: um orçamento antigo não pode sumir do aviso porque há 50 ordens mais novas.
    ctx.supabase.from("service_orders").select("id, number, vehicles!inner(org_id)").eq("vehicles.org_id", ctx.org.id).eq("status", "awaiting_approval").order("created_at", { ascending: false }),
  ]);
  const apList = mustData(apptRes, "agendamentos") as unknown as { id: string; status: AppointmentStatus; vehicle_id: string; requested_by: string; requested_start: string; confirmed_start: string | null; response_note: string | null; appointment_photos: { path: string }[]; workshops: Shop | null; vehicles: V }[];
  const soList = mustData(orderRes, "ordens de serviço") as unknown as { id: string; number: number; status: ServiceOrderStatus; created_at: string; workshops: Shop | null; vehicles: V }[];
  const grantList = mustData(grantRes, "acessos das oficinas") as unknown as { id: string; scope: GrantScope; expires_at: string | null; workshops: { name: string } | null; vehicles: V }[];
  const active = apList.filter((a) => ["requested", "reschedule_proposed", "confirmed"].includes(a.status));
  const urls = await workshopFileLinks(ctx.supabase, active.flatMap((a) => a.appointment_photos.map((x) => x.path)));
  const past = apList.filter((a) => !active.includes(a));
  const awaiting = mustData(awaitingRes, "orçamentos aguardando") as unknown as { id: string; number: number }[];
  const shownAppts = [...active, ...past.slice(0, 10)];
  const apptTotal = apptRes.count ?? apList.length, soTotal = orderRes.count ?? soList.length;

  return (
    <>
      <PageHeader title="Agendamentos e ordens de serviço" actions={viewer ? undefined : <LinkButton href="/app/oficinas">Agendar em uma oficina</LinkButton>} />
      {viewer && erro !== "veiculo" && <div className="mb-4"><Notice>{READ_ONLY_ROLE}</Notice></div>}
      {pedido && <div className="mb-4"><Notice tone="success">Pedido enviado. Você será avisado quando a oficina responder.{fotos && ` ${fotos} ${plural(Number(fotos), "foto não foi enviada", "fotos não foram enviadas")}; mande pela conversa.`}</Notice></div>}
      {erro && <div className="mb-4"><Notice tone="error">{erro === "veiculo" ? readOnlyReason(ctx.role) : erro === "horario" ? "A oficina mudou o horário proposto depois que você abriu a página. Nada foi confirmado. Confira o novo horário e responda de novo." : "Não foi possível atualizar o agendamento. Se era um horário proposto, ele pode ter sido ocupado: fale com a oficina."}</Notice></div>}
      {awaiting.length > 0 && <div className="mb-4"><Notice tone="warn">{awaiting.length} {plural(awaiting.length, "orçamento", "orçamentos")} aguardando sua aprovação: {awaiting.map((s) => <Link key={s.id} href={`/app/agendamentos/os/${s.id}`} className="num ml-1 font-semibold underline">OS #{s.number}</Link>)}</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 text-[22px] font-bold">Agendamentos</h2>
          {apList.length === 0 ? <p className="text-[15px] text-slate-600">Nenhum agendamento. Escolha uma oficina e peça um horário. A resposta chega aqui e nos alertas.</p> : (
            <ul className="divide-y divide-slate-200 text-[15px]">
              {shownAppts.map((a) => (
                <li key={a.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">{a.workshops?.name ?? "Oficina"}</div>
                      <div className="text-sm text-slate-600">{a.vehicles ? <VehicleName name={vehicleName(a.vehicles)} /> : ""} · <span className="num">{formatDateTime(a.confirmed_start ?? a.requested_start)}</span></div>
                      {a.response_note && <div className="mt-1 text-[13px] text-slate-600">Oficina: {a.response_note}</div>}
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[13px]">{APPOINTMENT_STATUS_LABEL[a.status]}</span>
                  </div>
                  {active.includes(a) && isSuspended(a.workshops) && <div className="mt-2"><Notice tone="warn">Oficina suspensa pela equipe EasyCARe. Seu horário não foi cancelado. Fale com a oficina antes de levar o veículo ou cancele aqui.</Notice></div>}
                  {active.includes(a) && a.appointment_photos.length > 0 && <div className="mt-2"><PhotoStrip photos={a.appointment_photos.map((x) => x.path)} urls={urls} label="Foto enviada" size="size-12" /></div>}
                  {active.includes(a) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                    {!viewer && blocked.has(a.vehicle_id) && <p className="basis-full text-[13px] text-slate-600">{READ_ONLY_VEHICLE}{a.requested_by === ctx.user.id && " Como o pedido é seu, você ainda pode cancelá-lo."}</p>}
                    {!blocked.has(a.vehicle_id) && <form action={startConversation}><input type="hidden" name="appointment" value={a.id} /><input type="hidden" name="side" value="customer" /><button className={buttonClass("secondary")}><MessageSquare className="size-4" aria-hidden /> Conversar</button></form>}
                    {canLog(ctx.role) && a.status === "reschedule_proposed" && !blocked.has(a.vehicle_id) && <form action={updateMyAppointment}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="seen_start" value={a.confirmed_start ?? ""} />
                      <button name="action" value="accept" className={buttonClass("primary")}>Aceitar {formatDateTime(a.confirmed_start)}</button>
                    </form>}
                    {canLog(ctx.role) && (!blocked.has(a.vehicle_id) || a.requested_by === ctx.user.id) && <ConfirmForm action={cancelMyAppointment} fields={{ id: a.id }} variant="danger"
                      label="Cancelar" question="Cancelar este agendamento? A oficina é avisada e o horário fica livre. Para voltar atrás, só com um novo pedido." confirm="Cancelar agendamento" />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {apptTotal > shownAppts.length && <p className="mt-3 text-sm text-slate-600">Mostrando os {shownAppts.length} mais recentes de {apptTotal} agendamentos.</p>}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-[22px] font-bold">Ordens de serviço</h2>
          {soList.length === 0 ? <p className="text-sm text-slate-500">Quando a oficina receber seu veículo, a OS aparece aqui com orçamento, andamento e conversa.</p> : (
            <ul className="divide-y divide-slate-200 text-[15px]">
              {soList.map((s) => (
                <li key={s.id}>
                  <Link href={`/app/agendamentos/os/${s.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0"><span className="block truncate font-medium">{s.workshops?.name} · <span className="num">OS #{s.number}</span></span>
                      <span className="text-sm text-slate-600">{s.vehicles ? <VehicleName name={vehicleName(s.vehicles)} /> : ""} · {formatDate(s.created_at)}</span>
                      {isSuspended(s.workshops) && s.status !== "delivered" && s.status !== "canceled" && <span className="block text-[13px] font-semibold text-status-urgent-ink">Oficina suspensa</span>}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[13px] ${s.status === "awaiting_approval" ? "bg-amber-100 text-amber-900" : "bg-slate-100"}`}>{SO_STATUS_LABEL[s.status]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {soTotal > soList.length && <p className="mt-3 text-sm text-slate-600">Mostrando as {soList.length} mais recentes de {soTotal} ordens de serviço. As demais aparecem no histórico do veículo.</p>}
        </Card>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
      <WarrantiesPanel supabase={ctx.supabase} vehicleIds={vehicleIds} />
      <Card className="p-5">
        <h2 className="mb-1 text-[22px] font-bold">Oficinas com acesso aos seus veículos</h2>
        <p className="mb-3 text-sm text-slate-600">Você controla o que cada oficina vê. Revogar impede novas consultas; o que já foi registrado na OS permanece.</p>
        {grantList.length === 0 ? <p className="text-sm text-slate-500">Nenhuma autorização ativa.</p> : (
          <ul className="divide-y divide-slate-200 text-[15px]">
            {grantList.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0"><div className="font-medium">{g.workshops?.name}</div>
                  <div className="text-sm text-slate-600">{g.vehicles ? <VehicleName name={vehicleName(g.vehicles)} /> : ""} · {GRANT_SCOPE_LABEL[g.scope]} · {g.expires_at ? `até ${formatDate(g.expires_at)}` : "sem prazo"}</div></div>
                {canManage(ctx.role) && <ConfirmForm action={revokeGrant} fields={{ id: g.id }} variant="danger" label="Revogar" confirm="Revogar acesso"
                  question={`${g.workshops?.name ?? "A oficina"} deixa de ver este veículo. Para liberar de novo, só com outro agendamento.`} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
      </div>
    </>
  );
}
