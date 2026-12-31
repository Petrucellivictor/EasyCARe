import { ScrollNav } from "@/components/ui/ScrollNav";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, FileCheck2, Inbox, MessageSquare, Timer } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { QUOTE_DECISION_LABEL } from "@/lib/labels";
import { formatDateTime, formatPlate, plural, vehicleLabel } from "@/lib/format";
import { daysAgoIso, formatHours, medianResponseHours, waitLabel, waitLevel, type WaitLevel } from "@/lib/inbox";
import type { QuoteDecision, ServiceOrderStatus, VehicleType } from "@/lib/types";
import { messagePreview, type ChatKind } from "@/lib/chat";
import { mustData } from "@/lib/db-result";
import { latestByOrder, requestedOptions, type RequestedService } from "@/lib/workshop-requested";
import { respondAppointment } from "../actions";

export const metadata: Metadata = { title: "Solicitações" };

type V = { make_name: string; model_name: string; model_year: number | null; plate: string | null; vehicle_type: VehicleType } | null;
type Tab = "todas" | "pedidos" | "orcamentos" | "mensagens";
const TABS: { id: Tab; label: string }[] = [
  { id: "todas", label: "Todas" }, { id: "pedidos", label: "Pedidos de horário" },
  { id: "orcamentos", label: "Orçamentos respondidos" }, { id: "mensagens", label: "Mensagens" },
];
const WAIT_CLS: Record<WaitLevel, string> = {
  fresh: "bg-accent-50 text-accent-700 dark:bg-accent-500/15",
  waiting: "bg-status-soon/15 text-status-soon-ink",
  late: "bg-status-overdue/12 text-status-overdue-ink",
};

interface Req { id: string; created_at: string; requested_start: string; description: string | null; contact_name: string | null; contact_phone: string | null; catalog_ids: string[]; service_ids: string[]; vehicles: V }
interface Quote { id: string; decision: QuoteDecision; note: string | null; decided_at: string; service_orders: { id: string; number: number; status: ServiceOrderStatus; vehicles: V } }
interface Msg { id: string; body: string | null; created_at: string; sender_side: string; conversation_id: string; kind: ChatKind; chat_conversations: { vehicles: V } }
interface Ev { created_at: string; appointments: { created_at: string } }

type Entry =
  | { kind: "request"; at: string; data: Req }
  | { kind: "quote"; at: string; data: Quote }
  | { kind: "chat"; at: string; data: { id: string; count: number; last: Msg } };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba } = await searchParams;
  const tab: Tab = TABS.find((t) => t.id === aba)?.id ?? "todas";
  const w = await requireWorkshop();
  const since = daysAgoIso(30);

  const [reqRes, quoteRes, msgRes, evRes, reqCountRes, catRes, svcRes] = await Promise.all([
    w.supabase.from("appointments")
      .select("id, created_at, requested_start, description, contact_name, contact_phone, catalog_ids, service_ids, vehicles(make_name, model_name, model_year, plate, vehicle_type)")
      .eq("workshop_id", w.workshop.id).eq("status", "requested").order("created_at").limit(50),
    w.supabase.from("quote_approvals")
      .select("id, decision, note, decided_at, service_orders!inner(id, number, status, workshop_id, vehicles(make_name, model_name, model_year, plate, vehicle_type))")
      .eq("service_orders.workshop_id", w.workshop.id).eq("service_orders.status", "awaiting_approval")
      .gte("decided_at", since).order("decided_at", { ascending: false }).limit(50),
    w.supabase.from("chat_messages")
      .select("id, body, kind, created_at, sender_side, conversation_id, chat_conversations!inner(workshop_id, vehicles(make_name, model_name, model_year, plate, vehicle_type))")
      .eq("chat_conversations.workshop_id", w.workshop.id).eq("sender_side", "customer").is("read_at", null).order("created_at", { ascending: false }).limit(200),
    w.supabase.from("appointment_events").select("created_at, appointments!inner(created_at, workshop_id)")
      .eq("appointments.workshop_id", w.workshop.id).eq("from_status", "requested").gte("created_at", since).limit(500),
    w.supabase.from("appointments").select("id", { count: "exact", head: true }).eq("workshop_id", w.workshop.id).gte("created_at", since),
    w.supabase.from("maintenance_catalog").select("id, name"),
    w.supabase.from("workshop_services").select("id, name, catalog_id").eq("workshop_id", w.workshop.id),
  ]);

  const requests = mustData(reqRes, "pedidos de horário") as unknown as Req[];
  const quotes = latestByOrder(mustData(quoteRes, "respostas de orçamento") as unknown as Quote[]);
  const msgs = mustData(msgRes, "mensagens novas") as unknown as Msg[];
  const chats = new Map<string, { id: string; count: number; last: Msg }>();
  for (const m of msgs) {
    const id = m.conversation_id;
    const c = chats.get(id);
    if (c) c.count++; else chats.set(id, { id, count: 1, last: m });
  }
  if (reqCountRes.error) throw new Error("Falha ao consultar: total de pedidos");
  const catalog = mustData(catRes, "itens de manutenção") as { id: string; name: string }[];
  const services = mustData(svcRes, "serviços da oficina") as RequestedService[];
  const median = medianResponseHours((mustData(evRes, "tempo de resposta") as unknown as Ev[]).map((e) => ({ requestedAt: e.appointments.created_at, respondedAt: e.created_at })));

  const entries: Entry[] = [
    ...(tab === "todas" || tab === "pedidos" ? requests.map((r) => ({ kind: "request" as const, at: r.created_at, data: r })) : []),
    ...(tab === "todas" || tab === "orcamentos" ? quotes.map((q) => ({ kind: "quote" as const, at: q.decided_at, data: q })) : []),
    ...(tab === "todas" || tab === "mensagens" ? [...chats.values()].map((c) => ({ kind: "chat" as const, at: c.last.created_at, data: c })) : []),
  ].sort((a, b) => a.at.localeCompare(b.at)); // mais antigo primeiro: quem espera há mais tempo
  const counts: Record<Tab, number> = { todas: requests.length + quotes.length + chats.size, pedidos: requests.length, orcamentos: quotes.length, mensagens: chats.size };
  const late = [...requests.map((r) => r.created_at), ...quotes.map((q) => q.decided_at), ...[...chats.values()].map((c) => c.last.created_at)].filter((t) => waitLevel(t) === "late").length;

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Solicitações" description="Tudo o que espera uma resposta da oficina, de quem espera há mais tempo para o mais recente." />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4"><div className="flex items-center gap-1.5 text-xs text-slate-500"><Inbox className="size-4" /> Aguardando resposta</div><div className="num mt-1 text-2xl font-bold">{counts.todas}</div></Card>
        <Card className="p-4"><div className="flex items-center gap-1.5 text-xs text-slate-500"><Timer className="size-4" /> Há mais de 24 h</div><div className={`num mt-1 text-2xl font-bold ${late ? "text-status-overdue-ink" : ""}`}>{late}</div></Card>
        <Card className="p-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-500"><CalendarClock className="size-4" /> Tempo de resposta a pedidos</div>
          <div className="num mt-1 text-2xl font-bold">{median != null ? formatHours(median) : "—"}</div>
          <div className="text-[11px] text-slate-500">mediana dos últimos 30 dias · <span className="num">{reqCountRes.count ?? 0}</span> {plural(reqCountRes.count ?? 0, "pedido", "pedidos")}</div>
        </Card>
      </div>

      <ScrollNav label="Filtrar solicitações" activeKey={tab} className="mb-5 flex gap-1.5 p-px pb-1">
        {TABS.map((t) => (
          <Link key={t.id} href={t.id === "todas" ? "/app/oficina/solicitacoes" : `/app/oficina/solicitacoes?aba=${t.id}`} aria-current={tab === t.id ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${tab === t.id ? "bg-brand-600 text-white" : "bg-panel text-slate-600 ring-1 ring-slate-200 hover:text-ink"}`}>
            {t.label} {counts[t.id] > 0 && <span className={`num rounded-full px-1.5 text-xs ${tab === t.id ? "bg-white/20" : "bg-slate-100"}`}>{counts[t.id]}</span>}
          </Link>
        ))}
      </ScrollNav>

      {entries.length === 0 ? (
        <EmptyState icon={<Inbox className="size-6" />} title="Nada esperando por você" description="Novos pedidos de horário, respostas de orçamento e mensagens de clientes aparecem aqui." />
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => {
            const lvl = waitLevel(e.at);
            const wait = <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${WAIT_CLS[lvl]}`}>{waitLabel(e.at)}</span>;
            if (e.kind === "request") {
              const r = e.data;
              const asked = requestedOptions(r, services, catalog);
              return (
                <li key={`r-${r.id}`}>
                  <Card className="p-4 sm:p-5">
                    <Head icon={<CalendarClock className="size-4" />} tag="Pedido de horário" v={r.vehicles} wait={wait} />
                    <p className="mt-2 text-sm"><span className="text-slate-500">Quer:</span> <span className="num font-semibold">{formatDateTime(r.requested_start)}</span> · {r.contact_name ?? "Cliente"}{r.contact_phone && <> · <a className="num text-brand-700 underline" href={`tel:${r.contact_phone}`}>{r.contact_phone}</a></>}</p>
                    {asked.length > 0 && <p className="mt-1 text-sm"><span className="text-slate-500">Serviços:</span> {asked.map((o) => o.label).join(", ")}</p>}
                    {r.description && <p className="mt-1 text-sm"><span className="text-slate-500">Relato:</span> {r.description}</p>}
                    <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 md:grid-cols-3">
                      <ActionForm action={respondAppointment} submitLabel="Confirmar horário" pendingText="Confirmando…">
                        <input type="hidden" name="id" value={r.id} /><input type="hidden" name="action" value="confirm" />
                      </ActionForm>
                      <details className="md:col-span-2">
                        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-[14px] px-3 text-sm font-semibold text-brand-700 hover:bg-slate-100">Propor outro horário ou recusar</summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <ActionForm action={respondAppointment} submitLabel="Propor horário" variant="secondary">
                            <input type="hidden" name="id" value={r.id} /><input type="hidden" name="action" value="propose" />
                            <Field label="Novo horário" htmlFor={`p-${r.id}`}><Input id={`p-${r.id}`} type="datetime-local" name="proposed_start" required /></Field>
                          </ActionForm>
                          <ActionForm action={respondAppointment} submitLabel="Recusar" variant="danger">
                            <input type="hidden" name="id" value={r.id} /><input type="hidden" name="action" value="decline" />
                            <Field label="Motivo" htmlFor={`d-${r.id}`}><Input id={`d-${r.id}`} name="note" required /></Field>
                          </ActionForm>
                        </div>
                      </details>
                    </div>
                  </Card>
                </li>
              );
            }
            if (e.kind === "quote") {
              const q = e.data;
              return (
                <li key={`q-${q.id}`}>
                  <Link href={`/app/oficina/os/${q.service_orders.id}`} className="block rounded-[20px] transition hover:-translate-y-0.5">
                    <Card className="p-4 sm:p-5">
                      <Head icon={<FileCheck2 className="size-4" />} tag={`OS #${q.service_orders.number}`} v={q.service_orders.vehicles} wait={wait} />
                      <p className="mt-2 text-sm"><strong>{QUOTE_DECISION_LABEL[q.decision]}</strong>{q.note ? `: “${q.note}”` : ""}</p>
                      <p className="mt-1 text-xs font-semibold text-brand-700">Abrir a OS e seguir com o serviço</p>
                    </Card>
                  </Link>
                </li>
              );
            }
            const c = e.data;
            return (
              <li key={`c-${c.id}`}>
                <Link href={`/app/oficina/conversas/${c.id}`} className="block rounded-[20px] transition hover:-translate-y-0.5">
                  <Card className="p-4 sm:p-5">
                    <Head icon={<MessageSquare className="size-4" />} tag={c.count === 1 ? "1 mensagem nova" : `${c.count} mensagens novas`} v={c.last.chat_conversations.vehicles} wait={wait} />
                    <p className="mt-2 line-clamp-2 text-sm text-slate-700">{messagePreview(c.last)}</p>
                    <p className="mt-1 text-xs font-semibold text-brand-700">Responder</p>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Head({ icon, tag, v, wait }: { icon: React.ReactNode; tag: string; v: V; wait: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-start gap-3">
        {v ? <VehicleTypeIcon type={v.vehicle_type} /> : null}
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.04em] text-slate-500 uppercase">{icon} {tag}</div>
          <div className="font-semibold">{v ? vehicleLabel(v) : "Veículo"} <span className="num text-sm font-normal text-slate-500">{formatPlate(v?.plate)}</span></div>
        </div>
      </div>
      {wait}
    </div>
  );
}
