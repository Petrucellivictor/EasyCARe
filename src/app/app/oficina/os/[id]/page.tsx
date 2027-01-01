import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireWorkshop } from "@/lib/workshop";
import { Card, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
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
import { mustData } from "@/lib/db-result";
import { loadRequested } from "@/lib/workshop-requested-server";
import { SoItemsTable } from "@/components/workshop/SoItemsTable";
import { CHECKLIST_KIND_LABEL, QUOTE_DECISION_LABEL, SO_NEXT, SO_STATUS_LABEL, WORKSHOP_ROLE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatDateTime, formatKm, formatPlate, isoToBrasiliaLocal, todayIso, vehicleLabel } from "@/lib/format";
import type { QuoteDecision, ServiceOrderItem, ServiceOrderStatus, VehicleType, WorkshopRole } from "@/lib/types";
import { addSoItem, addWarranty, deliverServiceOrder, setSoStatus, updateSoDetails } from "../../actions";

export const metadata: Metadata = { title: "Ordem de serviço" };

interface So {
  id: string; number: number; status: ServiceOrderStatus; entry_km: number | null; requested_services: string | null; diagnosis: string | null;
  recommended_services: string | null; estimated_completion: string | null; technician_id: string | null; discount_cents: number; created_at: string;
  vehicle_id: string; appointment_id: string | null;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; vehicle_type: VehicleType; current_km: number; fuel: string | null; engine: string | null } | null;
  workshop_customers: { name: string; phone: string | null; email: string | null } | null;
}

export default async function WorkshopOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const w = await requireWorkshop();
  const { data } = await w.supabase.from("service_orders")
    .select("*, vehicles(make_name, model_name, model_year, plate, vehicle_type, current_km, fuel, engine), workshop_customers(name, phone, email)")
    .eq("id", id).eq("workshop_id", w.workshop.id).maybeSingle();
  const so = data as unknown as So | null;
  if (!so) notFound();

  const [itemsRes, { data: quotes }, { data: history }, { data: checklists }, { data: warranties }, { data: team }, catalogRes, { data: records }, { data: photos }, requested, inUse] = await Promise.all([
    w.supabase.from("service_order_items").select("*").eq("service_order_id", id).order("created_at"),
    w.supabase.from("quote_approvals").select("id, decision, note, decided_at").eq("service_order_id", id).order("decided_at", { ascending: false }),
    w.supabase.from("service_order_status_history").select("id, to_status, created_at").eq("service_order_id", id).order("created_at", { ascending: false }),
    w.supabase.from("checklists").select(CHECKLIST_COLUMNS).eq("service_order_id", id),
    w.supabase.from("warranties").select(WARRANTY_COLUMNS).eq("service_order_id", id).order("created_at", { ascending: false }),
    w.supabase.rpc("workshop_team", { p_ws: w.workshop.id }),
    w.supabase.from("maintenance_catalog").select("id, name, applies_to, is_active").order("sort_order"),
    w.supabase.from("maintenance_records").select("id, title, performed_at, km, provider_name").eq("vehicle_id", so.vehicle_id).is("voided_at", null).order("performed_at", { ascending: false }).limit(5),
    so.appointment_id ? w.supabase.from("appointment_photos").select("path").eq("appointment_id", so.appointment_id).order("created_at") : Promise.resolve({ data: [] }),
    loadRequested(w.supabase, w.workshop.id, so.appointment_id),
    catalogInUse(w.supabase, [so.vehicle_id]),
  ]);
  const itemList = mustData(itemsRes, "itens da OS") as ServiceOrderItem[];
  const closed = so.status === "delivered" || so.status === "canceled";
  const vType = so.vehicles?.vehicle_type;
  const linked = new Set([...requested.map((o) => o.catalogId), ...itemList.map((i) => i.catalog_id), ...(inUse.get(so.vehicle_id) ?? [])]);
  // O que já foi pedido, vinculado ou usado no veículo aparece mesmo que o item tenha saído do catálogo.
  const catalogList = (mustData(catalogRes, "itens de manutenção") as { id: string; name: string; applies_to: VehicleType[] | null; is_active: boolean }[])
    .filter((c) => linked.has(c.id) || (c.is_active && (!c.applies_to || (vType && c.applies_to.includes(vType))))).map(({ id, name }) => ({ id, name }));
  const teamList = ((team ?? []) as { user_id: string; full_name: string | null; role: WorkshopRole; is_active: boolean }[]).filter((t) => t.is_active);
  const ckList = (checklists ?? []) as unknown as Checklist[];
  const approvedItems = itemList.filter((i) => i.approval_status === "approved");
  const problemPhotos = ((photos ?? []) as { path: string }[]).map((x) => x.path);
  const urls = await workshopFileLinks(w.supabase, [...problemPhotos, ...checklistPaths(ckList)]);

  return (
    <>
      <PageHeader eyebrow={<Link href="/app/oficina/os" className="inline-flex min-h-11 items-center hover:underline">Ordens de serviço</Link>} title={`OS #${so.number}`}
        description={<>{so.vehicles ? vehicleLabel(so.vehicles) : "Veículo"} · <span className="num">{formatPlate(so.vehicles?.plate)}</span> · aberta em {formatDate(so.created_at)}</>}
        actions={<span className="rounded-full bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-800 ring-1 ring-brand-200">{SO_STATUS_LABEL[so.status]}</span>} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="mb-3 font-bold">Orçamento</h2>
            <SoItemsTable items={itemList} discountCents={so.discount_cents} soId={so.id} editable={!closed} planNames={Object.fromEntries(catalogList.map((c) => [c.id, c.name]))} />
            {!closed && (
              <details className="mt-4 rounded-xl ring-1 ring-slate-200">
                <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-brand-700">Adicionar item</summary>
                <div className="border-t border-slate-200 p-4">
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
              </details>
            )}
            {(quotes ?? []).length > 0 && (
              <div className="mt-5 border-t border-slate-200 pt-4">
                <h3 className="mb-2 text-sm font-medium">Respostas do cliente</h3>
                <ul className="space-y-1.5 text-sm">
                  {((quotes ?? []) as { id: string; decision: QuoteDecision; note: string | null; decided_at: string }[]).map((q) => (
                    <li key={q.id}><span className="num text-slate-500">{formatDateTime(q.decided_at)}</span> · <strong>{QUOTE_DECISION_LABEL[q.decision]}</strong>{q.note && <> · “{q.note}”</>}</li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-bold">Diagnóstico e prazo</h2>
            {requested.length > 0 && <p className="mb-2 text-sm"><span className="text-slate-500">Pedido no agendamento:</span> {requested.map((o) => o.label).join(", ")}</p>}
            {so.requested_services && <p className="mb-3 text-sm"><span className="text-slate-500">{requested.length > 0 ? "Relato do cliente:" : "Solicitado pelo cliente:"}</span> {so.requested_services}</p>}
            {problemPhotos.length > 0 && <div className="mb-4"><PhotoStrip photos={problemPhotos} urls={urls} label="Foto enviada pelo cliente" /></div>}
            {closed ? (
              <dl className="space-y-2 text-sm">
                <div><dt className="text-slate-500">Diagnóstico</dt><dd className="whitespace-pre-line">{so.diagnosis ?? "Não registrado."}</dd></div>
                {so.recommended_services && <div><dt className="text-slate-500">Recomendado para o futuro</dt><dd className="whitespace-pre-line">{so.recommended_services}</dd></div>}
                <div><dt className="text-slate-500">Técnico responsável</dt><dd>{teamList.find((t) => t.user_id === so.technician_id)?.full_name ?? "Não definido"}</dd></div>
              </dl>
            ) : <ActionForm action={updateSoDetails} submitLabel="Salvar" variant="secondary">
              <input type="hidden" name="id" value={so.id} />
              <fieldset className="min-w-0 space-y-4">
                <Field label="Diagnóstico" htmlFor="diagnosis"><Textarea id="diagnosis" name="diagnosis" defaultValue={so.diagnosis ?? ""} /></Field>
                <Field label="Serviços recomendados para o futuro" htmlFor="recommended_services"><Textarea id="recommended_services" name="recommended_services" defaultValue={so.recommended_services ?? ""} className="min-h-16" /></Field>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Previsão de conclusão" htmlFor="estimated_completion"><Input id="estimated_completion" name="estimated_completion" type="datetime-local" defaultValue={so.estimated_completion ? isoToBrasiliaLocal(so.estimated_completion) : ""} /></Field>
                  <Field label="Técnico responsável" htmlFor="technician_id">
                    <Select id="technician_id" name="technician_id" defaultValue={so.technician_id ?? ""}><option value="">—</option>{teamList.map((t) => <option key={t.user_id} value={t.user_id}>{t.full_name ?? "Sem nome"} ({WORKSHOP_ROLE_LABEL[t.role]})</option>)}</Select>
                  </Field>
                  <Field label="Desconto (R$)" htmlFor="discount"><Input id="discount" name="discount" inputMode="decimal" defaultValue={so.discount_cents ? (so.discount_cents / 100).toFixed(2).replace(".", ",") : ""} className="num" /></Field>
                </div>
              </fieldset>
            </ActionForm>}
          </Card>

          <div className={`grid grid-cols-[minmax(0,1fr)] gap-6 ${closed ? "md:grid-cols-2" : ""}`}>
            {(["check_in", "check_out"] as const).map((kind) => {
              const ck = ckList.find((c) => c.kind === kind);
              return (
                <Card key={kind} className="p-5">
                  <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-bold">{CHECKLIST_KIND_LABEL[kind]}</h2>
                    <Link href={`/app/oficina/os/${so.id}/documento/${kind === "check_in" ? "recepcao" : "entrega"}`} className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">Documento</Link></div>
                  {ck && <ChecklistView checklist={ck} urls={urls} />}
                  {!closed && !ck?.customer_confirmed_at && (
                    <details className="mt-3 rounded-xl ring-1 ring-slate-200">
                      <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-brand-700">{ck ? "Editar checklist" : "Preencher checklist"}</summary>
                      <div className="border-t border-slate-200 p-4"><ChecklistForm soId={so.id} kind={kind} checklist={ck} entryKm={so.entry_km} /></div>
                    </details>
                  )}
                  {!ck && closed && <p className="text-sm text-slate-500">Não preenchido.</p>}
                </Card>
              );
            })}
          </div>

          <ChatPanel supabase={w.supabase} serviceOrderId={so.id} userId={w.user.id} side="workshop" otherLabel={so.workshop_customers?.name ?? "Cliente"} canceled={so.status === "canceled"} hasItems={!closed && itemList.some((i) => i.approval_status !== "rejected")} />
        </div>

        <div className="space-y-6">
          <Card className="p-5 text-sm">
            <h2 className="mb-3 font-bold">Cliente e veículo</h2>
            <p className="font-medium">{so.workshop_customers?.name ?? "—"}</p>
            {so.workshop_customers?.phone && <p><a className="num inline-flex min-h-11 items-center text-brand-700 underline" href={`tel:${so.workshop_customers.phone}`}>{so.workshop_customers.phone}</a></p>}
            {so.workshop_customers?.email && <p className="truncate text-slate-600">{so.workshop_customers.email}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-y-1.5">
              <dt className="text-slate-500">Km de entrada</dt><dd className="num">{formatKm(so.entry_km)}</dd>
              <dt className="text-slate-500">Km atual (app)</dt><dd className="num">{formatKm(so.vehicles?.current_km)}</dd>
              {so.vehicles?.engine && <><dt className="text-slate-500">Motor</dt><dd>{so.vehicles.engine}</dd></>}
            </dl>
            {(records ?? []).length > 0 && (
              <>
                <h3 className="mt-4 mb-1.5 font-medium">Últimos serviços (autorizado pelo cliente)</h3>
                <ul className="space-y-1 text-xs text-slate-600">
                  {((records ?? []) as { id: string; title: string; performed_at: string; km: number; provider_name: string | null }[]).map((r) => (
                    <li key={r.id}><span className="num">{formatDate(r.performed_at)} · {formatKm(r.km)}</span> · {r.title}</li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          {!closed && SO_NEXT[so.status].length > 0 && (
            <Card className="p-5">
              <h2 className="mb-3 font-bold">Andamento</h2>
              <ActionForm action={setSoStatus} submitLabel="Atualizar status" variant="secondary">
                <input type="hidden" name="id" value={so.id} />
                <Field label="Próximo status" htmlFor="status">
                  <Select id="status" name="status">{SO_NEXT[so.status].map((s) => <option key={s} value={s}>{SO_STATUS_LABEL[s]}</option>)}</Select>
                </Field>
                <p className="text-xs text-slate-500">“Aguardando aprovação” avisa o cliente. A execução só avança quando não houver itens pendentes.</p>
              </ActionForm>
            </Card>
          )}

          {(so.status === "completed" || so.status === "ready_for_pickup") && (
            <Card className="p-5 ring-2 ring-brand-200">
              <h2 className="mb-1 font-bold">Entregar veículo</h2>
              <p className="mb-3 text-sm text-slate-600">Registra os itens aprovados ({formatBRL(approvedItems.reduce((s, i) => s + Math.round(Number(i.quantity) * i.unit_price_cents), 0) - so.discount_cents)}) no histórico do cliente e atualiza o plano de manutenção.</p>
              <ActionForm action={deliverServiceOrder} submitLabel="Confirmar entrega" pendingText="Registrando…">
                <input type="hidden" name="id" value={so.id} />
                <Field label="Km de saída" htmlFor="exit_km" required><Input id="exit_km" name="exit_km" inputMode="numeric" className="num" defaultValue={Math.max(so.entry_km ?? 0, so.vehicles?.current_km ?? 0) || ""} required /></Field>
                <DeliveryPlan requested={requested} items={itemList.map(({ catalog_id, approval_status, requested_service_id, requested_catalog_id }) => ({ catalog_id, approval_status, requested_service_id, requested_catalog_id }))} catalog={catalogList} />
              </ActionForm>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="mb-3 font-bold">Garantias</h2>
            {(warranties ?? []).length === 0 ? <p className="mb-3 text-sm text-slate-500">Nenhuma garantia registrada.</p> : (
              <div className="mb-4"><WarrantyList rows={(warranties ?? []) as unknown as WarrantyRow[]} today={todayIso()} /></div>
            )}
            {so.status !== "canceled" && (
              <details className="rounded-xl ring-1 ring-slate-200">
                <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-brand-700">Registrar garantia</summary>
                <div className="border-t border-slate-200 p-4">
                  <KeepForm action={addWarranty} submitLabel="Registrar" variant="secondary" resetOnOk>
                    <input type="hidden" name="id" value={so.id} />
                    <Field label="Item vinculado" htmlFor="service_order_item_id">
                      <Select id="service_order_item_id" name="service_order_item_id" defaultValue=""><option value="">—</option>{approvedItems.map((i) => <option key={i.id} value={i.id}>{i.description}</option>)}</Select>
                    </Field>
                    <Field label="Peça ou serviço" htmlFor="part_name" required><Input id="part_name" name="part_name" required /></Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Fabricante" htmlFor="manufacturer"><Input id="manufacturer" name="manufacturer" /></Field>
                      <Field label="Lote" htmlFor="lot_number"><Input id="lot_number" name="lot_number" /></Field>
                      <Field label="Instalação" htmlFor="installed_at" required><Input id="installed_at" name="installed_at" type="date" defaultValue={todayIso()} required /></Field>
                      <Field label="Válida até" htmlFor="warranty_until"><Input id="warranty_until" name="warranty_until" type="date" /></Field>
                      <Field label="Ou até (km)" htmlFor="km_limit"><Input id="km_limit" name="km_limit" inputMode="numeric" className="num" /></Field>
                      <Field label="Referência" htmlFor="reference"><Input id="reference" name="reference" /></Field>
                    </div>
                    <Field label="Condições" htmlFor="conditions"><Textarea id="conditions" name="conditions" className="min-h-16" /></Field>
                    <Field label="Nota fiscal (PDF ou foto)" htmlFor="invoice"><Input id="invoice" name="invoice" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" /></Field>
                    <PhotoInput name="photo" max={1} label="Foto da peça instalada" hint="Ajuda se o cliente precisar acionar a garantia." />
                  </KeepForm>
                </div>
              </details>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-bold">Histórico de status</h2>
            <ol className="space-y-1.5 text-sm">
              {((history ?? []) as { id: number; to_status: ServiceOrderStatus; created_at: string }[]).map((h) => (
                <li key={h.id} className="flex justify-between gap-2"><span>{SO_STATUS_LABEL[h.to_status]}</span><span className="num text-slate-500">{formatDateTime(h.created_at)}</span></li>
              ))}
            </ol>
          </Card>
          {closed && <Notice tone="info">OS encerrada. Alterações não são mais permitidas.</Notice>}
          <Link href="/app/oficina/os" className={buttonClass("ghost")}>Voltar para a lista</Link>
        </div>
      </div>
    </>
  );
}
