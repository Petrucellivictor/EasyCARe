import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canManage, getContext } from "@/lib/auth";
import { blockedVehicles, readOnlyReason } from "@/lib/fleet/drivers";
import { vehicleAccess } from "@/lib/telemetry/access";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { checklistPaths, ChecklistView, type Checklist } from "@/components/workshop/ChecklistView";
import { ConfirmChecklist } from "@/components/workshop/ConfirmChecklist";
import { PhotoStrip } from "@/components/workshop/PhotoStrip";
import { WARRANTY_COLUMNS, WarrantyList, type WarrantyRow } from "@/components/workshop/WarrantyList";
import { OrderFiles } from "@/components/workshop/OrderFiles";
import type { OrderFileKind } from "@/lib/walk-in";
import { workshopFileHref } from "@/lib/workshop-links";
import { workshopFileLinks } from "@/lib/workshop-files";
import { PaymentSummary } from "@/components/workshop/PaymentSummary";
import { paymentSummary } from "@/lib/order-payments";
import { isMissingObject, mustData } from "@/lib/db-result";
import { SoItemsTable } from "@/components/workshop/SoItemsTable";
import { CHECKLIST_KIND_LABEL, QUOTE_DECISION_LABEL, SO_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatDateTime, itemTotalCents, plural, todayIso, vehicleLabel } from "@/lib/format";
import { formatUsage, usageCopy, usageUnit, vehicleIdText } from "@/lib/usage";
import type { FuelType, QuoteDecision, ServiceOrderItem, ServiceOrderStatus, VehicleType, WorkshopStatus } from "@/lib/types";
import { isSuspended } from "@/lib/workshop-status";
import { decideQuote, submitReview } from "../../actions";

export const metadata: Metadata = { title: "Ordem de serviço" };

interface So {
  id: string; number: number; status: ServiceOrderStatus; entry_km: number | null; requested_services: string | null; diagnosis: string | null;
  recommended_services: string | null; estimated_completion: string | null; created_at: string; vehicle_id: string; appointment_id: string | null;
  workshops: { id: string; name: string; phone: string | null; status: WorkshopStatus } | null;
  vehicles: { org_id: string; make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType; fuel: FuelType | null; current_km: number } | null;
}

/** Resposta de `service_order_view`. */
interface OrderView { quote: string; discount_cents: number; items: ServiceOrderItem[]; checklists: (Checklist & { fingerprint: string })[] }

export default async function CustomerOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await getContext();
  // Itens, desconto e checklist vêm com as impressões em uma só leitura: a decisão vale exatamente para o que está na tela.
  const { data: viewData, error: viewError } = await ctx.supabase.rpc("service_order_view", { p_so: id });
  if (viewError) throw new Error(viewError.message);
  const view = viewData as OrderView | null;
  if (!view) notFound();
  const { data } = await ctx.supabase.from("service_orders")
    .select("id, number, status, entry_km, requested_services, diagnosis, recommended_services, estimated_completion, created_at, vehicle_id, appointment_id, workshops(id, name, phone, status), vehicles(org_id, make_name, model_name, model_year, plate, hull_registration, vehicle_type, fuel, current_km)")
    .eq("id", id).maybeSingle();
  const so = data as unknown as So | null;
  if (!so || !so.vehicles || !ctx.memberships.some((m) => m.org_id === so.vehicles?.org_id)) notFound();

  const [{ data: quotes }, { data: history }, { data: review }, { data: record }, { data: warranties }, { data: photos }, fileRes, payRes] = await Promise.all([
    ctx.supabase.from("quote_approvals").select("id, decision, note, decided_at").eq("service_order_id", id).order("decided_at", { ascending: false }),
    ctx.supabase.from("service_order_status_history").select("id, to_status, created_at").eq("service_order_id", id).order("created_at", { ascending: false }),
    ctx.supabase.from("reviews").select("id, rating, comment").eq("service_order_id", id).eq("author_id", ctx.user.id).maybeSingle(),
    ctx.supabase.from("maintenance_records").select("id").eq("service_order_id", id).maybeSingle(),
    ctx.supabase.from("warranties").select(WARRANTY_COLUMNS).eq("service_order_id", id).order("warranty_until"),
    so.appointment_id ? ctx.supabase.from("appointment_photos").select("path").eq("appointment_id", so.appointment_id).order("created_at") : Promise.resolve({ data: [] }),
    ctx.supabase.from("service_order_files").select("id, kind, path, name, mime_type, note").eq("service_order_id", id).eq("visible_to_customer", true).order("created_at"),
    ctx.supabase.rpc("my_order_payments", { p_so: id }),
  ]);
  const files = mustData(fileRes, "arquivos da OS") as { id: string; kind: OrderFileKind; path: string; name: string; mime_type: string; note: string | null }[];
  // Durante a publicação o banco pode ainda não ter a função: a OS abre sem o cartão.
  if (payRes.error && !isMissingObject(payRes.error)) throw new Error(payRes.error.message);
  const payment = payRes.data ? paymentSummary.parse(payRes.data) : null;
  const type = so.vehicles.vehicle_type;
  const itemList = view.items;
  const planIds = [...new Set(itemList.flatMap((i) => (i.catalog_id ? [i.catalog_id] : [])))];
  const planItems = planIds.length ? mustData(await ctx.supabase.from("maintenance_catalog").select("id, name").in("id", planIds), "itens do plano") as { id: string; name: string }[] : [];
  const planNames = Object.fromEntries(planItems.map((c) => [c.id, c.name]));
  const pending = itemList.filter((i) => i.approval_status === "pending");
  // Itens ainda não recusados menos o desconto.
  const quoteTotal = Math.max(0, itemList.filter((i) => i.approval_status !== "rejected").reduce((t, i) => t + itemTotalCents(i), 0) - view.discount_cents);
  const memberRole = ctx.memberships.find((m) => m.org_id === so.vehicles?.org_id)?.role;
  const decider = memberRole ? canManage(memberRole) : false;
  const ckList = view.checklists;
  const problemPhotos = ((photos ?? []) as { path: string }[]).map((x) => x.path);
  const urls = await workshopFileLinks(ctx.supabase, [...problemPhotos, ...checklistPaths(ckList), ...files.filter((f) => f.mime_type.startsWith("image/")).map((f) => f.path)]);
  const guard = ((warranties ?? []) as unknown as WarrantyRow[]).map((g) => ({ ...g, currentKm: so.vehicles?.current_km ?? null, type: so.vehicles?.vehicle_type }));
  const { log: receiver } = await vehicleAccess(ctx.supabase, so.vehicle_id);
  const blocked = (await blockedVehicles(ctx.supabase, so.vehicles.org_id)).has(so.vehicle_id);
  const closed = so.status === "delivered" || so.status === "canceled";

  return (
    <>
      <PageHeader eyebrow={<Link href="/app/agendamentos" className="inline-flex min-h-11 items-center hover:underline">Agendamentos e OS</Link>} title={`${so.workshops?.name ?? "Oficina"} · OS #${so.number}`}
        description={<>{vehicleLabel(so.vehicles)} · <span className="num">{vehicleIdText(so.vehicles)}</span> · aberta em {formatDate(so.created_at)}{so.estimated_completion && <> · previsão <span className="num">{formatDateTime(so.estimated_completion)}</span></>}</>}
        actions={<span className="rounded-full bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-800 ring-1 ring-brand-200">{SO_STATUS_LABEL[so.status]}</span>} />

      {isSuspended(so.workshops) && !closed && <div className="mb-4"><Notice tone="warn">Oficina suspensa pela equipe EasyCARe. Esta ordem de serviço continua aberta. Combine o andamento e a retirada direto com a oficina{so.workshops?.phone ? <>: <span className="num">{so.workshops.phone}</span></> : ""}.</Notice></div>}
      {so.status === "delivered" && record && <div className="mb-4"><Notice tone="success">Serviço registrado no histórico do veículo. <Link className="underline" href={`/app/veiculos/${so.vehicle_id}?aba=historico`}>Ver histórico</Link></Notice></div>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="mb-3 font-bold">Orçamento</h2>
            {pending.length > 0 && decider && !closed ? (
              <ActionForm action={decideQuote} submitLabel="Enviar decisão" pendingText="Enviando…">
                <input type="hidden" name="so" value={so.id} />
                <input type="hidden" name="seen" value={view.quote} />
                <Notice tone="warn">Nenhum serviço é executado sem a sua aprovação. Desmarque o que não quiser fazer agora.</Notice>
                <SoItemsTable items={itemList} discountCents={view.discount_cents} soId={so.id} planNames={planNames} selectable />
                <p className="flex justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm font-semibold"><span>Total se você aprovar tudo</span><span className="num">{formatBRL(quoteTotal)}</span></p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Decisão" htmlFor="decision">
                    <Select id="decision" name="decision" defaultValue="approve">
                      <option value="approve">Aprovar itens marcados</option>
                      <option value="reject">Recusar todo o orçamento</option>
                      <option value="clarify">Tenho dúvidas (pedir esclarecimento)</option>
                    </Select>
                  </Field>
                  <Field label="Mensagem para a oficina" htmlFor="note" hint="Obrigatória ao pedir esclarecimento."><Input id="note" name="note" maxLength={1000} /></Field>
                </div>
              </ActionForm>
            ) : (
              <>
                <SoItemsTable items={itemList} discountCents={view.discount_cents} soId={so.id} planNames={planNames} />
                {pending.length > 0 && !decider && <p className="mt-3 text-sm text-slate-600">Itens aguardando aprovação de um titular, administrador ou gestor da conta.</p>}
              </>
            )}
            {(quotes ?? []).length > 0 && (
              <ul className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm">
                {((quotes ?? []) as { id: string; decision: QuoteDecision; note: string | null; decided_at: string }[]).map((q) => (
                  <li key={q.id}><span className="num text-slate-500">{formatDateTime(q.decided_at)}</span> · {QUOTE_DECISION_LABEL[q.decision]}{q.note && <> · “{q.note}”</>}</li>
                ))}
              </ul>
            )}
          </Card>

          {payment && <PaymentSummary data={payment} canceled={so.status === "canceled"} className="p-5" />}

          {(so.diagnosis || so.recommended_services || so.requested_services || problemPhotos.length > 0) && (
            <Card className="space-y-2 p-5 text-sm">
              {so.requested_services && <p><span className="text-slate-500">Você pediu:</span> {so.requested_services}</p>}
              {so.diagnosis && <p><span className="text-slate-500">Diagnóstico da oficina:</span> {so.diagnosis}</p>}
              {so.recommended_services && <p><span className="text-slate-500">Recomendado para o futuro:</span> {so.recommended_services}</p>}
              {problemPhotos.length > 0 && <div className="pt-1"><PhotoStrip photos={problemPhotos} urls={urls} label="Foto que você enviou" size="size-16" /></div>}
            </Card>
          )}

          {files.length > 0 && <Card className="p-5"><h2 className="mb-3 font-bold">Arquivos do atendimento</h2><OrderFiles files={files.map((f) => ({ ...f, href: workshopFileHref(f.path), thumb: urls.get(f.path) }))} /></Card>}

          <ChatPanel supabase={ctx.supabase} serviceOrderId={so.id} userId={ctx.user.id} side="customer" otherLabel={so.workshops?.name ?? "Oficina"} canceled={so.status === "canceled"} readOnly={blocked ? readOnlyReason(memberRole) : undefined} />
        </div>

        <div className="space-y-6">
          {ckList.map((ck) => (
            <Card key={ck.id} className="p-5">
              <div className="mb-1 flex items-center justify-between gap-2"><h2 className="font-bold">{CHECKLIST_KIND_LABEL[ck.kind]}</h2>
                <Link href={`/app/agendamentos/os/${so.id}/documento/${ck.kind === "check_in" ? "recepcao" : "entrega"}`} className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">Documento</Link></div>
              <ChecklistView checklist={ck} urls={urls} type={type} fuel={so.vehicles?.fuel ?? null} />
              {!ck.customer_confirmed_at && (receiver ? <ConfirmChecklist soId={so.id} checklistId={ck.id} seen={ck.fingerprint} />
                : <p className="mt-3 text-sm text-slate-600">{blocked ? readOnlyReason(memberRole) : "Quem só visualiza a conta não confirma o checklist."}</p>)}
            </Card>
          ))}

          {guard.length > 0 && <Card className="p-5"><h2 className="mb-3 font-bold">Garantias desta OS</h2><WarrantyList rows={guard} today={todayIso()} /></Card>}

          {so.status === "delivered" && decider && (
            <Card className="p-5">
              <h2 className="mb-3 font-bold">Avaliar atendimento</h2>
              {review ? <p className="text-sm">Sua nota: <span className="text-amber-600">{"★".repeat((review as { rating: number }).rating)}</span></p> : (
                <ActionForm action={submitReview} submitLabel="Enviar avaliação">
                  <input type="hidden" name="so" value={so.id} />
                  <fieldset className="min-w-0">
                    <legend className="mb-1.5 text-sm font-medium">Nota</legend>
                    <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="grid size-11 cursor-pointer place-items-center rounded-xl text-lg ring-1 ring-inset ring-slate-200 has-[:checked]:bg-amber-50 has-[:checked]:ring-amber-400">
                        <input type="radio" name="rating" value={n} className="sr-only" required /><span aria-hidden>{n}★</span><span className="sr-only">{n} {plural(n, "estrela", "estrelas")}</span>
                      </label>
                    ))}</div>
                  </fieldset>
                  <Field label="Comentário" htmlFor="comment"><Textarea id="comment" name="comment" maxLength={2000} className="min-h-20" /></Field>
                </ActionForm>
              )}
            </Card>
          )}

          <Card className="p-5 text-sm">
            <h2 className="mb-2 font-bold">Oficina</h2>
            <p className="font-medium">{so.workshops?.name}</p>
            {so.workshops?.phone && <a href={`tel:${so.workshops.phone}`} className="num inline-flex min-h-11 items-center text-brand-700 underline">{so.workshops.phone}</a>}
            <p className="mt-2 text-slate-600">{usageUnit(type) === "h" ? usageCopy(type).entry : "Km na entrada"}: <span className="num">{formatUsage(so.entry_km, type)}</span></p>
            <h3 className="mt-4 mb-1.5 font-medium">Andamento</h3>
            <ol className="space-y-1">
              {((history ?? []) as { id: number; to_status: ServiceOrderStatus; created_at: string }[]).map((h) => (
                <li key={h.id} className="flex justify-between gap-2"><span>{SO_STATUS_LABEL[h.to_status]}</span><span className="num text-slate-500">{formatDateTime(h.created_at)}</span></li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
