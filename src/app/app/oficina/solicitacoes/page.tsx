import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Inbox, Phone } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { ProposeTimeForm } from "@/components/workshop/ProposeTimeForm";
import { Tabs } from "@/components/ui/Tabs";
import { Plate } from "@/components/vehicle/Plate";
import { Fold } from "@/components/workshop/Fold";
import { whenShort } from "@/components/workshop/order-stage";
import { QUOTE_DECISION_LABEL } from "@/lib/labels";
import { plural, vehicleLabel } from "@/lib/format";
import { daysAgoIso, formatHours, medianResponseHours, waitLabel, waitLevel, type WaitLevel } from "@/lib/inbox";
import type { QuoteDecision, ServiceOrderStatus, VehicleType } from "@/lib/types";
import { messagePreview, type ChatKind } from "@/lib/chat";
import { mustData } from "@/lib/db-result";
import { latestByOrder, requestedOptions, type RequestedService } from "@/lib/workshop-requested";
import { respondAppointment } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Solicitações" };

type V = { make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType } | null;
type Tab = "todas" | "pedidos" | "orcamentos" | "mensagens";
const TABS: { id: Tab; label: string }[] = [
  { id: "todas", label: "Todas" }, { id: "pedidos", label: "Pedidos de horário" },
  { id: "orcamentos", label: "Orçamentos respondidos" }, { id: "mensagens", label: "Mensagens" },
];
const WAIT_CLS: Record<WaitLevel, string> = { fresh: "text-slate-600", waiting: "text-status-soon-ink", late: "text-status-overdue-ink" };

interface Req { id: string; created_at: string; requested_start: string; description: string | null; contact_name: string | null; contact_phone: string | null; catalog_ids: string[]; service_ids: string[]; duration_minutes: number; vehicles: V }
interface Quote { id: string; decision: QuoteDecision; note: string | null; decided_at: string; service_orders: { id: string; number: number; status: ServiceOrderStatus; vehicles: V } }
interface Msg { id: string; body: string | null; created_at: string; sender_side: string; conversation_id: string; kind: ChatKind; chat_conversations: { vehicles: V } }
interface Ev { created_at: string; appointments: { created_at: string } }

type Entry =
  | { kind: "request"; at: string; data: Req }
  | { kind: "quote"; at: string; data: Quote }
  | { kind: "chat"; at: string; data: { id: string; count: number; last: Msg } };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba } = single(await searchParams);
  const tab: Tab = TABS.find((t) => t.id === aba)?.id ?? "todas";
  const w = await requireWorkshop();
  const since = daysAgoIso(30);

  const [reqRes, quoteRes, msgRes, evRes, reqCountRes, catRes, svcRes] = await Promise.all([
    w.supabase.from("appointments")
      .select("id, created_at, requested_start, description, contact_name, contact_phone, catalog_ids, service_ids, duration_minutes, vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type)")
      .eq("workshop_id", w.workshop.id).eq("status", "requested").order("created_at").limit(50),
    w.supabase.from("quote_approvals")
      .select("id, decision, note, decided_at, service_orders!inner(id, number, status, workshop_id, vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type))")
      .eq("service_orders.workshop_id", w.workshop.id).eq("service_orders.status", "awaiting_approval").neq("channel", "workshop")
      .gte("decided_at", since).order("decided_at", { ascending: false }).limit(50),
    w.supabase.from("chat_messages")
      .select("id, body, kind, created_at, sender_side, conversation_id, chat_conversations!inner(workshop_id, vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type))")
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

      <dl className="mb-4 flex flex-wrap gap-x-10 gap-y-3">
        <div><dt className="text-[15px] text-slate-600">Aguardando resposta</dt><dd className="num text-[32px] leading-none font-bold">{counts.todas}</dd></div>
        <div><dt className="text-[15px] text-slate-600">Há mais de 24 h</dt><dd className={`num text-[32px] leading-none font-bold ${late ? "text-status-overdue-ink" : ""}`}>{late}</dd></div>
        <div><dt className="text-[15px] text-slate-600">Tempo de resposta a pedidos</dt><dd className="flex flex-wrap items-baseline gap-x-2"><span className="num text-[32px] leading-none font-bold">{median != null ? formatHours(median) : "sem dados"}</span><span className="text-[15px] text-slate-600">mediana de 30 dias, <span className="num">{reqCountRes.count ?? 0}</span> {plural(reqCountRes.count ?? 0, "pedido", "pedidos")}</span></dd></div>
      </dl>

      <Tabs label="Filtrar solicitações" active={tab} items={TABS.map((t) => ({ key: t.id, label: t.label, count: counts[t.id], href: t.id === "todas" ? "/app/oficina/solicitacoes" : `/app/oficina/solicitacoes?aba=${t.id}` }))} />

      {entries.length === 0 ? (
        <EmptyState icon={<Inbox />} title="Nada esperando por você" description="Novos pedidos de horário, respostas de orçamento e mensagens de clientes aparecem aqui."
          action={<LinkButton variant="secondary" href="/app/oficina/agenda">Ver a agenda</LinkButton>} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-200">
            {entries.map((e) => {
              const wait = <span className={`num shrink-0 text-[15px] font-semibold ${WAIT_CLS[waitLevel(e.at)]}`}>{waitLabel(e.at)}</span>;
              if (e.kind === "request") {
                const r = e.data;
                const asked = requestedOptions(r, services, catalog);
                return (
                  <li key={`r-${r.id}`} className="px-4 py-4 sm:px-6">
                    <Head tag="Pedido de horário" v={r.vehicles} wait={wait} />
                    <p className="num mt-2 text-[19px] leading-7 font-bold first-letter:uppercase">{whenShort(r.requested_start)}</p>
                    <p className="flex flex-wrap items-center gap-x-3 text-[15px]"><span>{r.contact_name ?? "Cliente"}</span>{r.contact_phone && <a className="num link inline-flex min-h-11 items-center gap-1.5" href={`tel:${r.contact_phone}`}><Phone className="size-4" aria-hidden />{r.contact_phone}</a>}</p>
                    {asked.length > 0 && <p className="mt-1 text-[15px]"><span className="text-slate-600">Serviços:</span> {asked.map((o) => o.label).join(", ")}</p>}
                    {r.description && <p className="mt-1 max-w-2xl text-[15px]"><span className="text-slate-600">Relato:</span> {r.description}</p>}
                    <div className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-1">
                      <ActionForm action={respondAppointment} submitLabel="Confirmar horário" pendingText="Confirmando…">
                        <input type="hidden" name="id" value={r.id} /><input type="hidden" name="action" value="confirm" />
                      </ActionForm>
                      <Fold label="Propor outro horário ou recusar" className="open:basis-full">
                        <div className="grid max-w-3xl gap-x-8 gap-y-6 pt-2 pb-1 md:grid-cols-2">
                          <ProposeTimeForm id={r.id} hours={w.workshop.opening_hours} minutes={r.duration_minutes} />
                          <ActionForm action={respondAppointment} submitLabel="Recusar" variant="danger">
                            <input type="hidden" name="id" value={r.id} /><input type="hidden" name="action" value="decline" />
                            <Field label="Motivo" htmlFor={`d-${r.id}`}><Input id={`d-${r.id}`} name="note" required /></Field>
                          </ActionForm>
                        </div>
                      </Fold>
                    </div>
                  </li>
                );
              }
              const quote = e.kind === "quote" ? e.data : null;
              const chat = e.kind === "chat" ? e.data : null;
              return (
                <li key={quote ? `q-${quote.id}` : `c-${chat?.id}`}>
                  <Link href={quote ? `/app/oficina/os/${quote.service_orders.id}` : `/app/oficina/conversas/${chat?.id}`} className="block px-4 py-4 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6">
                    {quote && <><Head tag={`OS #${quote.service_orders.number}, orçamento respondido`} v={quote.service_orders.vehicles} wait={wait} />
                      <p className="mt-2 text-[15px]"><strong>{QUOTE_DECISION_LABEL[quote.decision]}</strong>{quote.note ? `: “${quote.note}”` : ""}</p></>}
                    {chat && <><Head tag={chat.count === 1 ? "1 mensagem nova" : `${chat.count} mensagens novas`} v={chat.last.chat_conversations.vehicles} wait={wait} />
                      <p className="mt-2 line-clamp-2 max-w-2xl text-[15px] text-slate-700">{messagePreview(chat.last)}</p></>}
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[15px] font-semibold text-brand-700">{quote ? "Abrir a OS e seguir com o serviço" : "Responder"} <ChevronRight className="size-4" aria-hidden /></p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}

function Head({ tag, v, wait }: { tag: string; v: V; wait: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-slate-600">{tag}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-display text-lg leading-tight font-semibold">{v ? vehicleLabel(v) : "Veículo"}</span><Plate plate={v?.plate} hull={v?.hull_registration} type={v?.vehicle_type} size="sm" /></p>
      </div>
      {wait}
    </div>
  );
}
