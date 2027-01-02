import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Phone } from "lucide-react";
import { canManageWorkshop, canReceive, requireWorkshop } from "@/lib/workshop";
import { Card, LinkButton, Notice } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { CHECKLIST_COLUMNS, checklistPaths, ChecklistView, type Checklist } from "@/components/workshop/ChecklistView";
import { ChecklistForm } from "@/components/workshop/ChecklistForm";
import { KeepForm } from "@/components/workshop/KeepForm";
import { PhotoInput } from "@/components/workshop/PhotoInput";
import { PhotoStrip } from "@/components/workshop/PhotoStrip";
import { WARRANTY_COLUMNS, WarrantyList, type WarrantyRow } from "@/components/workshop/WarrantyList";
import { workshopFileLinks } from "@/lib/workshop-files";
import { DeliveryPlan } from "@/components/workshop/DeliveryPlan";
import { RequestedLink } from "@/components/workshop/RequestedLink";
import { catalogInUse } from "@/lib/maintenance/service";
import { isMissingObject, mustData } from "@/lib/db-result";
import { loadRequested } from "@/lib/workshop-requested-server";
import { Fold } from "@/components/workshop/Fold";
import { OrderFiles } from "@/components/workshop/OrderFiles";
import { OrderFileForm } from "@/components/workshop/OrderFileForm";
import { OrderLinkCard } from "@/components/workshop/OrderLinkCard";
import { RecordAnswerForm } from "@/components/workshop/RecordAnswerForm";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { answerOrigin, type OrderFileKind, type QuoteChannel } from "@/lib/walk-in";
import { workshopFileHref } from "@/lib/workshop-links";
import { removeOrderFile, showOrderFile } from "../../balcao-actions";
import { OrderPayments } from "@/components/workshop/OrderPayments";
import { paidCents, PAYMENT_COLUMNS, type OrderPayment } from "@/lib/order-payments";
import { StockItemForm } from "@/components/workshop/StockItemForm";
import { fetchAll } from "@/lib/paginate";
import type { PartRow } from "@/lib/parts";
import { nextStep } from "@/components/workshop/next-step";
import { SoStatus, SoTrail } from "@/components/workshop/SoStatus";
import { dueLabel } from "@/components/workshop/order-stage";
import { TwinShot } from "@/components/twin/TwinShot";
import { Plate } from "@/components/vehicle/Plate";
import { quoteTotals, SoItemsTable } from "@/components/workshop/SoItemsTable";
import { CHECKLIST_KIND_LABEL, QUOTE_DECISION_LABEL, SO_NEXT, SO_STATUS_LABEL, WORKSHOP_ROLE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatDateTime, isoToBrasiliaLocal, todayIso, vehicleLabel } from "@/lib/format";
import { catalogAppliesTo } from "@/lib/maintenance/service";
import { formatUsage, usageCopy, usageUnit } from "@/lib/usage";
import type { CatalogItem, FuelType, QuoteDecision, ServiceOrderItem, ServiceOrderStatus, VehicleType, WorkshopRole } from "@/lib/types";
import { addSoItem, addWarranty, deliverServiceOrder, setSoStatus, updateSoDetails } from "../../actions";

export const metadata: Metadata = { title: "Ordem de serviço" };

interface So {
  id: string; number: number; status: ServiceOrderStatus; entry_km: number | null; requested_services: string | null; diagnosis: string | null;
  recommended_services: string | null; estimated_completion: string | null; technician_id: string | null; discount_cents: number; created_at: string;
  vehicle_id: string; appointment_id: string | null; payment_tracked: boolean;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; vehicle_type: VehicleType; hull_registration: string | null; current_km: number; fuel: FuelType | null; engine: string | null } | null;
  workshop_customers: { id: string; org_id: string | null; erased_at: string | null; name: string; phone: string | null; email: string | null } | null;
}

export default async function WorkshopOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const w = await requireWorkshop();
  const { data } = await w.supabase.from("service_orders")
    .select("*, vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type, current_km, fuel, engine), workshop_customers(id, org_id, erased_at, name, phone, email)")
    .eq("id", id).eq("workshop_id", w.workshop.id).maybeSingle();
  const so = data as unknown as So | null;
  if (!so) notFound();

  const money = canReceive(w.wsRole);
  const [itemsRes, quoteRes, historyRes, checklistRes, warrantyRes, { data: team }, catalogRes, { data: records }, { data: photos }, requested, inUse, fileRes, payRes] = await Promise.all([
    w.supabase.from("service_order_items").select("*").eq("service_order_id", id).order("created_at"),
    w.supabase.from("quote_approvals").select("id, decision, note, decided_at, decided_by, channel, signer_name").eq("service_order_id", id).order("decided_at", { ascending: false }),
    w.supabase.from("service_order_status_history").select("id, to_status, created_at").eq("service_order_id", id).order("created_at", { ascending: false }),
    w.supabase.from("checklists").select(CHECKLIST_COLUMNS).eq("service_order_id", id),
    w.supabase.from("warranties").select(WARRANTY_COLUMNS).eq("service_order_id", id).order("created_at", { ascending: false }),
    w.supabase.rpc("workshop_team", { p_ws: w.workshop.id }),
    w.supabase.from("maintenance_catalog").select("id, name, system, applies_to, energy, is_active").order("sort_order"),
    w.supabase.from("maintenance_records").select("id, title, performed_at, km, provider_name").eq("vehicle_id", so.vehicle_id).is("voided_at", null).order("performed_at", { ascending: false }).limit(5),
    so.appointment_id ? w.supabase.from("appointment_photos").select("path").eq("appointment_id", so.appointment_id).order("created_at") : Promise.resolve({ data: [] }),
    loadRequested(w.supabase, w.workshop.id, so.appointment_id),
    catalogInUse(w.supabase, [so.vehicle_id]),
    w.supabase.from("service_order_files").select("id, kind, path, name, mime_type, note, visible_to_customer").eq("service_order_id", id).order("created_at"),
    money ? w.supabase.from("service_order_payments").select(PAYMENT_COLUMNS).eq("service_order_id", id).order("paid_on").order("created_at") : null,
  ]);
  const walkIn = Boolean(so.workshop_customers?.org_id);
  const files = mustData(fileRes, "arquivos da OS") as { id: string; kind: OrderFileKind; path: string; name: string; mime_type: string; note: string | null; visible_to_customer: boolean }[];
  const itemList = mustData(itemsRes, "itens da OS") as ServiceOrderItem[];
  const closed = so.status === "delivered" || so.status === "canceled";
  const type = so.vehicles?.vehicle_type ?? "other";
  const copy = usageCopy(type);
  const hours = usageUnit(type) === "h";
  const linked = new Set([...requested.map((o) => o.catalogId), ...itemList.map((i) => i.catalog_id), ...(inUse.get(so.vehicle_id) ?? [])]);
  // O que já foi pedido, vinculado ou usado no veículo aparece mesmo que o item tenha saído do catálogo.
  const catalogRows = mustData(catalogRes, "itens de manutenção") as { id: string; name: string; system: string; applies_to: VehicleType[] | null; energy: CatalogItem["energy"]; is_active: boolean }[];
  const catalogList = catalogRows
    .filter((c) => linked.has(c.id) || (c.is_active && so.vehicles && catalogAppliesTo(c, so.vehicles))).map(({ id, name }) => ({ id, name }));
  const everyone = (team ?? []) as { user_id: string; full_name: string | null; role: WorkshopRole; is_active: boolean }[];
  const teamList = everyone.filter((t) => t.is_active);
  const staffName = (id: string | null) => { const n = everyone.find((t) => t.user_id === id)?.full_name; return n ? `, por ${n}` : ""; };
  // No retrato, acendem em azul as peças que entram nesta ordem.
  const working = itemList.filter((i) => i.approval_status !== "rejected").flatMap((i) => catalogRows.filter((c) => c.id === i.catalog_id).map((c) => ({ system: c.system, status: "scheduled" as const })));
  const ckList = mustData(checklistRes, "checklists") as unknown as Checklist[];
  const approvedItems = itemList.filter((i) => i.approval_status === "approved");
  const problemPhotos = ((photos ?? []) as { path: string }[]).map((x) => x.path);
  const urls = await workshopFileLinks(w.supabase, [...problemPhotos, ...checklistPaths(ckList), ...files.filter((f) => f.mime_type.startsWith("image/")).map((f) => f.path)]);

  const quoteList = mustData(quoteRes, "respostas do cliente") as { id: string; decision: QuoteDecision; note: string | null; decided_at: string; decided_by: string | null; channel: QuoteChannel; signer_name: string | null }[];
  const steps = mustData(historyRes, "histórico da OS") as { id: number; to_status: ServiceOrderStatus; created_at: string }[];
  const lastServices = (records ?? []) as { id: string; title: string; performed_at: string; km: number; provider_name: string | null }[];
  const warranties = mustData(warrantyRes, "garantias da OS") as unknown as WarrantyRow[];
  const totals = quoteTotals(itemList, so.discount_cents);
  // Site novo com o banco ainda sem a tabela, durante a publicação: a OS abre sem o cartão.
  const showPayments = payRes != null && !isMissingObject(payRes.error);
  const payments = showPayments ? mustData(payRes, "recebimentos da OS") as OrderPayment[] : [];
  // Sem estoque cadastrado, ou com o banco ainda sem a tabela durante a publicação, o formulário comum basta.
  const parts = closed ? [] : await fetchAll<PartRow>((from, to) => w.supabase.rpc("workshop_parts_list", { p_ws: w.workshop.id }, { count: "exact" }).eq("is_active", true).order("name").order("id").range(from, to)
    .then((r) => (isMissingObject(r.error) ? { data: [], error: null, count: 0 } : { ...r, data: r.data as PartRow[] | null })));
  const due = dueLabel(so.estimated_completion, so.status);
  const step = nextStep(so.status, itemList, quoteList[0]?.decision ?? null, walkIn);
  const waiting = itemList.filter((i) => i.approval_status === "pending");
  const [linkRes, seenRes] = walkIn ? await Promise.all([
    w.supabase.from("service_order_links").select("view_count, last_viewed_at").eq("service_order_id", id).is("revoked_at", null).gt("expires_at", new Date().toISOString()),
    w.supabase.rpc("service_order_view", { p_so: id }),
  ]) : [null, null];
  const links = linkRes ? mustData(linkRes, "links da OS") as { view_count: number; last_viewed_at: string | null }[] : [];
  const lastView = links.map((l) => l.last_viewed_at).filter((x) => x != null).sort().at(-1) ?? null;
  // Itens e impressão da mesma leitura: a resposta registrada vale para o que está no formulário.
  const view = seenRes ? mustData(seenRes, "orçamento") as { quote: string; items: ServiceOrderItem[] } | null : null;
  const delivering = so.status === "completed" || so.status === "ready_for_pickup";
  const name = so.vehicles ? vehicleLabel(so.vehicles) : "Veículo";
  const customer = so.workshop_customers;

  return (
    // O alvo do Tab não fica sob o cabeçalho nem sob a faixa do total.
    <div className="[&_:is(a,button,summary,input,select,textarea)]:scroll-mt-32">
      <Link href="/app/oficina/os" className="-mt-2 inline-flex min-h-11 items-center gap-1 text-[15px] font-medium text-slate-600 hover:text-ink"><ChevronLeft className="size-4" aria-hidden /> Ordens de serviço</Link>
      <header className="mb-4 flex animate-fade-up flex-wrap items-center gap-x-5 gap-y-3">
        {so.vehicles && <TwinShot type={so.vehicles.vehicle_type} electric={so.vehicles.fuel === "electric"} items={working} className="h-32 w-full sm:h-36 sm:w-64" />}
        <Plate plate={so.vehicles?.plate} hull={so.vehicles?.hull_registration} type={type} size="lg" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-[32px] leading-[1.05] font-bold sm:text-[40px]">OS #{so.number}</h1>
          <p className="mt-1 text-lg leading-snug text-slate-700"><b className="font-semibold text-ink">{name}</b>, {customer?.name ?? "cliente não informado"}</p>
        </div>
        <div className="sm:text-right">
          <SoStatus status={so.status} className="font-display text-[19px] font-semibold" />
          <p className={`num text-[15px] ${due?.late ? "font-semibold text-status-overdue-ink" : "text-slate-600"}`}>{due ? due.text : `Aberta em ${formatDate(so.created_at)}`}</p>
        </div>
      </header>

      <div className="no-print sticky top-16 z-10 -mx-4 mb-5 flex min-h-12 items-center justify-between gap-3 border-y border-slate-200 bg-panel px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-b-xl lg:border-x lg:px-5">
        <a href="#orcamento" className="flex min-h-11 items-center text-[15px] font-semibold whitespace-nowrap text-brand-700">Ver orçamento</a>
        <p className="num flex flex-wrap items-baseline justify-end gap-x-4 text-right text-[15px] text-slate-600">
          {totals.pending > 0 && <span>{formatBRL(totals.pending)} sem resposta</span>}
          <span>Total <b className="ml-1 text-[20px] leading-none font-bold text-ink">{formatBRL(totals.total)}</b></span>
        </p>
      </div>

      <SoTrail status={so.status} reached={[...steps].reverse()} />

      {closed ? <div className="mb-6"><Notice tone="info">OS encerrada. Alterações não são mais permitidas.</Notice></div> : (
        <Card className="mb-6 overflow-hidden border-brand-400!">
          {delivering ? (
            <div className="grid gap-x-8 gap-y-4 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
              <div>
                <h2 className="text-[22px] font-bold">Entregar veículo</h2>
                <p className="mt-1 text-[15px] text-slate-600">Registra os itens aprovados (<span className="num font-semibold text-ink">{formatBRL(totals.total)}</span>) no histórico do cliente e atualiza o plano de manutenção.</p>
                {showPayments && so.payment_tracked && totals.total > paidCents(payments) && <p className="mt-2 text-[15px]"><a href="#pagamento" className="link">Falta receber <span className="num font-semibold">{formatBRL(totals.total - paidCents(payments))}</span></a></p>}
              </div>
              <ActionForm action={deliverServiceOrder} submitLabel="Confirmar entrega" pendingText="Registrando…">
                <input type="hidden" name="id" value={so.id} />
                <Field label={hours ? copy.exit : "Km de saída"} htmlFor="exit_km" required><Input id="exit_km" name="exit_km" inputMode="numeric" className="num" defaultValue={Math.max(so.entry_km ?? 0, so.vehicles?.current_km ?? 0) || ""} required /></Field>
                <DeliveryPlan requested={requested} items={itemList.map(({ catalog_id, approval_status, requested_service_id, requested_catalog_id }) => ({ catalog_id, approval_status, requested_service_id, requested_catalog_id }))} catalog={catalogList} />
              </ActionForm>
            </div>
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 p-5 sm:p-6">
              <div className="min-w-0 flex-1 basis-72"><h2 className="text-[22px] font-bold">{step.title}</h2><p className="mt-1 text-[15px] text-slate-600">{step.text}</p></div>
              {step.go ? (
                <ActionForm action={setSoStatus} submitLabel={step.go.label} pendingText="Atualizando…" className="w-full sm:w-auto" submitClassName="w-full min-h-12! sm:w-auto">
                  <input type="hidden" name="id" value={so.id} /><input type="hidden" name="status" value={step.go.status} />
                </ActionForm>
              ) : step.link && <LinkButton href={step.link.href} variant="secondary" className="w-full sm:w-auto">{step.link.label}</LinkButton>}
            </div>
          )}
          {SO_NEXT[so.status].length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
              <ActionForm action={setSoStatus} submitLabel="Atualizar status" variant="secondary" className="flex flex-wrap items-end gap-3 space-y-0! [&>[role=alert]]:basis-full [&>[role=status]]:basis-full" submitClassName="min-h-12! max-sm:w-full">
                <input type="hidden" name="id" value={so.id} />
                <div className="min-w-0 max-sm:w-full sm:w-72"><Field label="Próximo status" htmlFor="status">
                  <Select id="status" name="status">{SO_NEXT[so.status].map((s) => <option key={s} value={s}>{SO_STATUS_LABEL[s]}</option>)}</Select>
                </Field></div>
              </ActionForm>
              {SO_NEXT[so.status].includes("awaiting_approval") && <p className="mt-2 text-[13px] text-slate-600">“Aguardando aprovação” {walkIn ? "libera a resposta pelo link" : "avisa o cliente"}. A execução só avança quando não houver itens pendentes.</p>}
            </div>
          )}
        </Card>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card id="orcamento" className="scroll-mt-32">
            <div className="p-5 sm:p-6">
              <h2 className="mb-3 text-[22px] font-bold">Orçamento</h2>
              <SoItemsTable items={itemList} discountCents={so.discount_cents} soId={so.id} editable={!closed} planNames={Object.fromEntries(catalogList.map((c) => [c.id, c.name]))} />
            </div>
            {!closed && (<>
              {parts.length > 0 && (
                <Fold label="Adicionar peça do estoque" className="border-t border-slate-200" summaryClassName="flex! min-h-12! justify-between px-5 sm:px-6 hover:bg-slate-50">
                  <div className="px-5 pt-2 pb-5 sm:px-6"><StockItemForm soId={so.id} catalog={catalogList} parts={parts.map(({ id, name, brand, reference, price_cents, free, catalog_id, location }) => ({ id, name, brand, reference, price_cents, free, catalog_id, location }))} /></div>
                </Fold>
              )}
              <Fold label="Adicionar item" className="border-t border-slate-200" summaryClassName="flex! min-h-12! justify-between px-5 sm:px-6 hover:bg-slate-50">
                <div className="px-5 pt-2 pb-5 sm:px-6">
                  <ActionForm action={addSoItem} submitLabel="Adicionar ao orçamento">
                <input type="hidden" name="id" value={so.id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Tipo" htmlFor="kind"><Select id="kind" name="kind"><option value="labor">Serviço / mão de obra</option><option value="part">Peça</option></Select></Field>
                  <RequestedLink requested={requested} catalog={catalogList} />
                  <Field label="Marca (peça)" htmlFor="part_brand"><Input id="part_brand" name="part_brand" /></Field>
                  <Field label="Referência / código (peça)" htmlFor="part_reference"><Input id="part_reference" name="part_reference" /></Field>
                  <Field label="Quantidade" htmlFor="quantity"><Input id="quantity" name="quantity" defaultValue="1" inputMode="decimal" className="num" /></Field>
                  <Field label="Valor unitário (R$)" htmlFor="unit_price"><Input id="unit_price" name="unit_price" inputMode="decimal" placeholder="0,00" className="num" required /></Field>
                </div>
              </ActionForm>
                </div>
              </Fold>
            </>)}
            {quoteList.length > 0 && (
              <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                <h3 className="text-[17px] font-bold">Respostas do cliente</h3>
                <ul className="mt-1 space-y-1.5 text-[15px]">
                  {quoteList.map((q) => <li key={q.id}><strong>{QUOTE_DECISION_LABEL[q.decision]}</strong>{q.note && <>: “{q.note}”</>} <span className="text-slate-600"><span className="num">{formatDateTime(q.decided_at)}</span>{q.channel !== "app" && `, ${answerOrigin(q)}`}{q.channel === "workshop" && staffName(q.decided_by)}</span></li>)}
                </ul>
              </div>
            )}
          </Card>

          {showPayments && (so.status !== "canceled" || payments.length > 0) && (
            <OrderPayments soId={so.id} payments={payments} total={totals.total} canceled={so.status === "canceled"} tracked={so.payment_tracked} canVoid={canManageWorkshop(w.wsRole)} formKey={randomUUID()} />
          )}

          <Card className="p-5 sm:p-6">
            <h2 className="mb-3 text-[22px] font-bold">Diagnóstico e prazo</h2>
            {requested.length > 0 && <p className="mb-2 text-[15px]"><span className="text-slate-600">Pedido no agendamento:</span> {requested.map((o) => o.label).join(", ")}</p>}
            {so.requested_services && <p className="mb-4 text-[15px]"><span className="text-slate-600">{requested.length > 0 ? "Relato:" : "Solicitado pelo cliente:"}</span> {so.requested_services}</p>}
            {problemPhotos.length > 0 && <div className="mb-4"><PhotoStrip photos={problemPhotos} urls={urls} label="Foto enviada pelo cliente" /></div>}
            {closed ? (
              <dl className="space-y-3 text-[15px]">
                <div><dt className="text-slate-600">Diagnóstico</dt><dd className="whitespace-pre-line">{so.diagnosis ?? "Não registrado."}</dd></div>
                {so.recommended_services && <div><dt className="text-slate-600">Recomendado para o futuro</dt><dd className="whitespace-pre-line">{so.recommended_services}</dd></div>}
                <div><dt className="text-slate-600">Técnico responsável</dt><dd>{teamList.find((t) => t.user_id === so.technician_id)?.full_name ?? "Não definido"}</dd></div>
              </dl>
            ) : <ActionForm action={updateSoDetails} submitLabel="Salvar" variant="secondary">
              <input type="hidden" name="id" value={so.id} />
              <fieldset className="min-w-0 space-y-4">
                <Field label="Diagnóstico" htmlFor="diagnosis"><Textarea id="diagnosis" name="diagnosis" defaultValue={so.diagnosis ?? ""} /></Field>
                <Field label="Serviços recomendados para o futuro" htmlFor="recommended_services"><Textarea id="recommended_services" name="recommended_services" defaultValue={so.recommended_services ?? ""} className="min-h-16" /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Previsão de conclusão" htmlFor="estimated_completion"><Input id="estimated_completion" name="estimated_completion" type="datetime-local" defaultValue={so.estimated_completion ? isoToBrasiliaLocal(so.estimated_completion) : ""} /></Field>
                  <Field label="Técnico responsável" htmlFor="technician_id">
                    <Select id="technician_id" name="technician_id" defaultValue={so.technician_id ?? ""}><option value="">Não definido</option>{teamList.map((t) => <option key={t.user_id} value={t.user_id}>{t.full_name ?? "Sem nome"} ({WORKSHOP_ROLE_LABEL[t.role]})</option>)}</Select>
                  </Field>
                  <Field label="Desconto (R$)" htmlFor="discount"><Input id="discount" name="discount" inputMode="decimal" defaultValue={so.discount_cents ? (so.discount_cents / 100).toFixed(2).replace(".", ",") : ""} className="num" /></Field>
                </div>
              </fieldset>
            </ActionForm>}
          </Card>

          <Card className={`grid grid-cols-[minmax(0,1fr)] divide-y divide-slate-200 ${closed ? "md:grid-cols-2 md:divide-x md:divide-y-0" : ""}`}>
            {(["check_in", "check_out"] as const).map((kind) => {
              const ck = ckList.find((c) => c.kind === kind);
              return (
                <section key={kind} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-x-4"><h2 className="text-[19px] font-bold">{CHECKLIST_KIND_LABEL[kind]}</h2>
                    <Link href={`/app/oficina/os/${so.id}/documento/${kind === "check_in" ? "recepcao" : "entrega"}`} className="link inline-flex min-h-11 items-center text-[15px]">Documento<span className="sr-only"> de {kind === "check_in" ? "recepção" : "entrega"}</span></Link></div>
                  {ck ? <ChecklistView checklist={ck} urls={urls} type={type} fuel={so.vehicles?.fuel ?? null} /> : <p className="text-[15px] text-slate-600">{closed ? "Não preenchido." : kind === "check_in" ? "Registre o estado do veículo na chegada, com fotos." + (walkIn ? "" : " O cliente confirma pelo app.") : "Registre o estado do veículo antes de devolver."}</p>}
                  {!closed && !ck?.customer_confirmed_at && (
                    <Fold label={ck ? "Editar checklist" : "Preencher checklist"} className="mt-1"><div className="pt-3 pb-2"><ChecklistForm soId={so.id} kind={kind} checklist={ck} entryKm={so.entry_km} type={type} fuel={so.vehicles?.fuel ?? null} /></div></Fold>
                  )}
                </section>
              );
            })}
          </Card>

          <Card id="arquivos" className="scroll-mt-32 p-5 sm:p-6">
            <h2 className="mb-3 text-[22px] font-bold">Arquivos</h2>
            {files.length === 0 ? <p className="text-[15px] text-slate-600">Guarde aqui as fotos do serviço, a nota fiscal e os laudos. O cliente vê o que você liberar.</p> : (
              <OrderFiles files={files.map((f) => ({
                ...f, href: workshopFileHref(f.path), thumb: urls.get(f.path), hidden: !f.visible_to_customer,
                actions: <div className="flex flex-wrap gap-x-3">
                  {!f.visible_to_customer && <ConfirmForm action={showOrderFile} fields={{ id: so.id, file: f.id }} label="Mostrar ao cliente" ariaLabel={`Mostrar ao cliente ${f.note ?? f.name}`} confirm="Mostrar" question={closed ? "O cliente passa a ver este arquivo. Com a OS encerrada, não dá para esconder de novo." : "O cliente passa a ver este arquivo."} openerClassName="link inline-flex min-h-11 items-center text-[13px]" />}
                  {!closed && <ConfirmForm action={removeOrderFile} fields={{ id: so.id, file: f.id }} label="Remover" ariaLabel={`Remover ${f.note ?? f.name}`} confirm="Remover" question="O arquivo é apagado. Não dá para desfazer." openerClassName="inline-flex min-h-11 items-center text-[13px] font-semibold text-status-overdue-ink" />}
                </div>,
              }))} />
            )}
            {so.status !== "canceled" && !customer?.erased_at && <Fold label="Adicionar arquivos" className="mt-3"><div className="pt-3"><OrderFileForm soId={so.id} delivered={so.status === "delivered"} /></div></Fold>}
          </Card>

          {walkIn ? (
            <Card id="cliente-link" className="scroll-mt-32">
              <div className="p-5 sm:p-6"><h2 className="mb-2 text-[22px] font-bold">Link para o cliente</h2>
                <OrderLinkCard soId={so.id} active={links.length} views={links.reduce((n, l) => n + l.view_count, 0)} lastView={lastView ? formatDateTime(lastView) : null} phone={customer?.phone ?? null} canCreate={so.status !== "canceled" && !customer?.erased_at}
                  message={{ workshop: w.workshop.name, number: so.number, customer: customer?.name ?? null, pending: closed ? [] : waiting.map(({ quantity, unit_price_cents }) => ({ quantity, unit_price_cents })) }} /></div>
              {!closed && waiting.length > 0 && <Fold label="Registrar resposta dada por telefone ou no balcão" className="border-t border-slate-200" summaryClassName="flex! min-h-12! justify-between px-5 sm:px-6 hover:bg-slate-50"><div className="px-5 pt-2 pb-5 sm:px-6"><RecordAnswerForm soId={so.id} seen={view?.quote ?? ""} items={(view?.items ?? []).filter((i) => i.approval_status === "pending")} /></div></Fold>}
            </Card>
          ) : <ChatPanel supabase={w.supabase} serviceOrderId={so.id} userId={w.user.id} side="workshop" otherLabel={customer?.name ?? "Cliente"} canceled={so.status === "canceled"} hasItems={!closed && itemList.some((i) => i.approval_status !== "rejected")} />}
        </div>

        <Card className="divide-y divide-slate-200 text-[15px]">
          <section className="p-5">
            <h2 className="text-[19px] font-bold">Cliente e veículo</h2>
            <p className="mt-1 font-semibold">{walkIn && !customer?.erased_at ? <Link href={`/app/oficina/clientes/${customer?.id}`} className="link inline-flex min-h-11 items-center">{customer?.name}</Link> : customer?.name ?? "Cliente não informado"}</p>
            {walkIn && <p className="text-slate-600">Não usa o app</p>}
            {customer?.phone && <p><a className="num link inline-flex min-h-11 items-center gap-2" href={`tel:${customer.phone}`}><Phone className="size-4" aria-hidden />{customer.phone}</a></p>}
            {customer?.email && <p className="truncate text-slate-600">{customer.email}</p>}
            <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5">
              <dt className="text-slate-600">Aberta em</dt><dd className="num text-right font-medium">{formatDate(so.created_at)}</dd>
              <dt className="text-slate-600">{hours ? copy.entry : "Km de entrada"}</dt><dd className="num text-right font-medium">{formatUsage(so.entry_km, type)}</dd>
              <dt className="text-slate-600">{hours ? copy.current : walkIn ? "Km atual" : "Km atual (app)"}</dt><dd className="num text-right font-medium">{formatUsage(so.vehicles?.current_km, type)}</dd>
              {so.vehicles?.engine && <><dt className="text-slate-600">Motor</dt><dd className="text-right font-medium">{so.vehicles.engine}</dd></>}
            </dl>
            {lastServices.length > 0 && (
              <>
                <h3 className="mt-4 text-[17px] font-bold">Últimos serviços</h3>
                <p className="text-[13px] text-slate-600">{walkIn ? "Feitos na sua oficina." : "O cliente autorizou ver o histórico."}</p>
                <ul className="mt-1 divide-y divide-slate-200">{lastServices.map((r) => <li key={r.id} className="py-1.5"><span className="block">{r.title}</span><span className="num block text-slate-600">{formatDate(r.performed_at)}, {formatUsage(r.km, type)}</span></li>)}</ul>
              </>
            )}
          </section>
          <section className="p-5">
            <h2 className="text-[19px] font-bold">Garantias</h2>
            {warranties.length === 0 ? <p className="mt-1 text-slate-600">Nenhuma garantia registrada.</p> : <div className="mt-3"><WarrantyList rows={warranties} today={todayIso()} type={type} /></div>}
            {so.status !== "canceled" && <Fold label="Registrar garantia" className="mt-1"><div className="pt-2">
              <KeepForm action={addWarranty} submitLabel="Registrar" variant="secondary" resetOnOk>
                    <input type="hidden" name="id" value={so.id} />
                    <Field label="Item vinculado" htmlFor="service_order_item_id">
                      <Select id="service_order_item_id" name="service_order_item_id" defaultValue=""><option value="">Nenhum</option>{approvedItems.map((i) => <option key={i.id} value={i.id}>{i.description}</option>)}</Select>
                    </Field>
                    <Field label="Peça ou serviço" htmlFor="part_name" required><Input id="part_name" name="part_name" required /></Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Fabricante" htmlFor="manufacturer"><Input id="manufacturer" name="manufacturer" /></Field>
                      <Field label="Lote" htmlFor="lot_number"><Input id="lot_number" name="lot_number" /></Field>
                      <Field label="Instalação" htmlFor="installed_at" required><Input id="installed_at" name="installed_at" type="date" defaultValue={todayIso()} required /></Field>
                      <Field label="Válida até" htmlFor="warranty_until"><Input id="warranty_until" name="warranty_until" type="date" /></Field>
                      <Field label={hours ? "Ou até (horas de motor)" : "Ou até (km)"} htmlFor="km_limit"><Input id="km_limit" name="km_limit" inputMode="numeric" className="num" /></Field>
                      <Field label="Referência" htmlFor="reference"><Input id="reference" name="reference" /></Field>
                    </div>
                    <Field label="Condições" htmlFor="conditions"><Textarea id="conditions" name="conditions" className="min-h-16" /></Field>
                    <Field label="Nota fiscal (PDF ou foto)" htmlFor="invoice"><Input id="invoice" name="invoice" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" /></Field>
                    <PhotoInput name="photo" max={1} label="Foto da peça instalada" hint="Ajuda se o cliente precisar acionar a garantia." />
                  </KeepForm>
            </div></Fold>}
          </section>
          <section className="p-5">
            <h2 className="text-[19px] font-bold">Histórico de status</h2>
            <ol className="mt-1 divide-y divide-slate-200">
              {steps.map((h) => <li key={h.id} className="py-1.5"><span className="block">{SO_STATUS_LABEL[h.to_status]}</span><span className="num block text-slate-600">{formatDateTime(h.created_at)}</span></li>)}
            </ol>
          </section>
        </Card>
      </div>
    </div>
  );
}
