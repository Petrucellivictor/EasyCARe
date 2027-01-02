import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { ArrowLeft, CalendarClock, ClipboardList, MessagesSquare } from "lucide-react";
import { EmptyState, Notice, PageHeader, LinkButton, buttonClass } from "@/components/ui/primitives";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { chatHref, inboxWhen, messagePreview, type ChatSide, type InboxRow } from "@/lib/chat";
import { loadInbox, loadMessages, loadSenderNames } from "@/lib/chat-server";
import { APPOINTMENT_STATUS_LABEL, SO_STATUS_LABEL } from "@/lib/labels";
import { formatDateTime, formatPlate } from "@/lib/format";
import { blockedVehicles, readOnlyReason } from "@/lib/fleet/drivers";
import { VehicleName } from "@/components/vehicle/VehicleName";
import { vehicleName } from "@/lib/vehicle-name";
import type { OrgRole } from "@/lib/types";
import { ChatThread } from "./ChatThread";
import { InboxLive } from "./InboxLive";

const vehicle = (r: InboxRow) => (r.make_name ? `${r.make_name} ${r.model_name ?? ""}`.trim() : "Veículo");

/** Lista de conversas e, ao lado (ou no lugar, no celular), a conversa aberta. */
export async function ConversationsView({ supabase, side, scope, userId, role, activeId, failed }: {
  supabase: SupabaseClient; side: ChatSide; scope: string; userId: string; role?: OrgRole; activeId?: string; failed?: boolean;
}) {
  const rows = await loadInbox(supabase, side, scope);
  const active = activeId ? rows.find((r) => r.id === activeId) ?? null : null;
  const [messages, names, items] = active
    ? await Promise.all([
        loadMessages(supabase, active.id), loadSenderNames(supabase, active.id),
        side === "workshop" && active.service_order_id
          ? supabase.from("service_order_items").select("id", { count: "exact", head: true }).eq("service_order_id", active.service_order_id).neq("approval_status", "rejected").then((r) => r.count ?? 0)
          : Promise.resolve(0),
      ])
    : [[], {}, 0];
  const readOnly = active && side === "customer" && (await blockedVehicles(supabase, scope)).has(active.vehicle_id) ? readOnlyReason(role) : undefined;
  const other = (r: InboxRow) => (side === "workshop" ? r.customer_name : r.workshop_name);
  const total = rows.reduce((n, r) => n + r.unread, 0);
  const base = side === "workshop" ? "/app/oficina/conversas" : "/app/chat";

  return (
    <>
      <InboxLive quiet={!!active} />
      {active && <h1 className="sr-only lg:hidden">Conversa com {other(active)}</h1>}
      <div className={active ? "hidden lg:block" : ""}>
        <PageHeader title="Conversas" description={total > 0 ? `${total} ${total === 1 ? "mensagem não lida" : "mensagens não lidas"}.` : side === "workshop" ? "Fale com os clientes sobre pedidos de horário e ordens de serviço." : "Fale com as oficinas sobre seus agendamentos e serviços."} />
      </div>
      {failed && <div className="mb-4"><Notice tone="error">Não foi possível abrir essa conversa. O atendimento pode ter sido cancelado.</Notice></div>}
      {activeId && !active && <div className="mb-4"><Notice tone="error">Conversa não encontrada nesta conta.</Notice></div>}
      {rows.length === 0 ? (
        <EmptyState icon={<MessagesSquare className="size-6" />} title="Nenhuma conversa ainda"
          description={side === "workshop" ? "Abra um pedido na agenda ou uma ordem de serviço e envie a primeira mensagem ao cliente." : "Depois de pedir um horário, você pode conversar com a oficina a partir do agendamento."}
          action={<LinkButton href={side === "workshop" ? "/app/oficina/agenda" : "/app/agendamentos"}>{side === "workshop" ? "Ir para a agenda" : "Ver agendamentos"}</LinkButton>} />
      ) : (
        <div className="card grid overflow-hidden lg:h-[calc(100dvh-15.5rem)] lg:min-h-[32rem] lg:grid-cols-[minmax(17rem,21rem)_minmax(0,1fr)]">
          <nav aria-label="Lista de conversas" className={`min-h-0 overflow-y-auto border-slate-200 lg:border-r ${active ? "hidden lg:block" : ""}`}>
            <ul className="divide-y divide-slate-200">
              {rows.map((r) => {
                const on = r.id === active?.id;
                return (
                  <li key={r.id}>
                    <Link href={chatHref(side, r.id)} aria-current={on ? "page" : undefined} className={`flex gap-3 px-4 py-3.5 transition-colors focus-visible:outline-offset-[-2px] ${on ? "bg-brand-50" : "hover:bg-slate-50"}`}>
                      <span className={`mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl ${r.unread ? "bg-accent-50 text-accent-700" : "bg-slate-100 text-slate-600"}`}><VehicleTypeIcon type={r.vehicle_type} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2"><span className={`truncate ${r.unread ? "font-bold" : "font-semibold"}`}>{other(r)}</span><span className="num shrink-0 text-[13px] text-slate-500">{inboxWhen(r.last_at)}</span></span>
                        <span className="block truncate text-[13px] text-slate-500">{r.make_name ? <VehicleName name={vehicleName({ ...r, make_name: r.make_name, model_name: r.model_name ?? "" })} /> : "Veículo"}{r.so_number != null ? <>, OS <span className="num">{r.so_number}</span></> : r.appointment_status ? `, ${APPOINTMENT_STATUS_LABEL[r.appointment_status].toLowerCase()}` : ""}</span>
                        <span className="mt-0.5 flex items-center gap-2">
                          <span className={`min-w-0 flex-1 truncate text-sm ${r.unread ? "font-semibold text-ink" : "text-slate-600"}`}>{r.last_side === side && "Você: "}{messagePreview({ kind: r.last_kind, body: r.last_body })}</span>
                          {r.unread > 0 && <span className="num shrink-0 rounded-full bg-accent-500 px-1.5 text-[13px] leading-5 font-bold text-brand-950"><span className="sr-only">Não lidas: </span>{r.unread}</span>}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {active ? (
            <section aria-label={`Conversa com ${other(active)}`} className="flex h-[calc(100dvh-12rem)] min-h-[30rem] min-w-0 flex-col lg:h-auto lg:min-h-0">
              <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-2 py-2.5 sm:px-4">
                <Link href={base} aria-label="Voltar para a lista de conversas" className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-slate-100 lg:hidden"><ArrowLeft className="size-5" /></Link>
                <div className="min-w-0 flex-1 basis-20">
                  <h2 className="truncate font-bold">{other(active)}</h2>
                  <p className="truncate text-[13px] text-slate-500">{vehicle(active)}{active.plate && <> <span className="num">{formatPlate(active.plate)}</span></>}, {active.so_status ? SO_STATUS_LABEL[active.so_status].toLowerCase() : active.appointment_status ? <>{APPOINTMENT_STATUS_LABEL[active.appointment_status].toLowerCase()} <span className="num">{formatDateTime(active.appointment_start)}</span></> : "atendimento"}</p>
                </div>
                {active.service_order_id
                  ? <Link href={side === "workshop" ? `/app/oficina/os/${active.service_order_id}` : `/app/agendamentos/os/${active.service_order_id}`} className={buttonClass("secondary", "shrink-0")}><ClipboardList className="size-4" aria-hidden /> OS <span className="num">{active.so_number}</span></Link>
                  : <Link href={side === "workshop" ? "/app/oficina/agenda" : "/app/agendamentos"} className={buttonClass("secondary", "shrink-0")}><CalendarClock className="size-4" aria-hidden /> <span className="max-sm:sr-only">Agendamento</span></Link>}
              </header>
              <ChatThread key={active.id} conversationId={active.id} side={side} userId={userId} otherLabel={other(active)} initial={messages} names={names}
                closed={active.is_closed} readOnly={readOnly} quoteSoId={items > 0 ? active.service_order_id : null} className="flex-1" />
            </section>
          ) : (
            <div className="hidden place-items-center bg-slate-50/60 p-8 text-center text-sm text-slate-500 lg:grid"><div><MessagesSquare className="mx-auto mb-3 size-8 text-slate-400" aria-hidden />Escolha uma conversa para abrir.</div></div>
          )}
        </div>
      )}
    </>
  );
}
