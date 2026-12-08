import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireWorkshop } from "@/lib/workshop";
import { Card, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ChecklistView, type Checklist } from "@/components/workshop/ChecklistView";
import { SoItemsTable } from "@/components/workshop/SoItemsTable";
import { CHECKLIST_ITEM_STATUS, CHECKLIST_KIND_LABEL, CHECKLIST_TEMPLATE, QUOTE_DECISION_LABEL, SO_NEXT, SO_STATUS_LABEL, WORKSHOP_ROLE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatDateTime, formatKm, formatPlate, isoToBrasiliaLocal, todayIso, vehicleLabel } from "@/lib/format";
import type { QuoteDecision, ServiceOrderItem, ServiceOrderStatus, VehicleType, WorkshopRole } from "@/lib/types";
import { addSoItem, addWarranty, deliverServiceOrder, saveChecklist, setSoStatus, updateSoDetails } from "../../actions";

export const metadata: Metadata = { title: "Ordem de serviço" };

interface So {
  id: string; number: number; status: ServiceOrderStatus; entry_km: number | null; requested_services: string | null; diagnosis: string | null;
  recommended_services: string | null; estimated_completion: string | null; technician_id: string | null; discount_cents: number; created_at: string;
  vehicle_id: string;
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

  const [{ data: items }, { data: quotes }, { data: history }, { data: checklists }, { data: warranties }, { data: team }, { data: catalog }, { data: records }] = await Promise.all([
    w.supabase.from("service_order_items").select("*").eq("service_order_id", id).order("created_at"),
    w.supabase.from("quote_approvals").select("id, decision, note, decided_at").eq("service_order_id", id).order("decided_at", { ascending: false }),
    w.supabase.from("service_order_status_history").select("id, to_status, created_at").eq("service_order_id", id).order("created_at", { ascending: false }),
    w.supabase.from("checklists").select("id, kind, km, fuel_level, notes, performed_at, customer_confirmed_at, checklist_items(section, label, status, note)").eq("service_order_id", id),
    w.supabase.from("warranties").select("id, part_name, manufacturer, installed_at, warranty_until, km_limit").eq("vehicle_id", so.vehicle_id).eq("workshop_id", w.workshop.id).order("created_at", { ascending: false }),
    w.supabase.rpc("workshop_team", { p_ws: w.workshop.id }),
    w.supabase.from("maintenance_catalog").select("id, name, applies_to").eq("is_active", true).order("sort_order"),
    w.supabase.from("maintenance_records").select("id, title, performed_at, km, provider_name").eq("vehicle_id", so.vehicle_id).is("voided_at", null).order("performed_at", { ascending: false }).limit(5),
  ]);
  const itemList = (items ?? []) as ServiceOrderItem[];
  const closed = so.status === "delivered" || so.status === "canceled";
  const vType = so.vehicles?.vehicle_type;
  const catalogList = ((catalog ?? []) as { id: string; name: string; applies_to: VehicleType[] | null }[]).filter((c) => !c.applies_to || (vType && c.applies_to.includes(vType)));
  const teamList = ((team ?? []) as { user_id: string; full_name: string | null; role: WorkshopRole; is_active: boolean }[]).filter((t) => t.is_active);
  const ckList = (checklists ?? []) as unknown as Checklist[];
  const approvedItems = itemList.filter((i) => i.approval_status === "approved");
  const back = `/app/oficina/os/${id}`;

  return (
    <>
      <PageHeader eyebrow={<Link href="/app/oficina/os" className="hover:underline">Ordens de serviço</Link>} title={`OS #${so.number}`}
        description={<>{so.vehicles ? vehicleLabel(so.vehicles) : "Veículo"} · <span className="num">{formatPlate(so.vehicles?.plate)}</span> · aberta em {formatDate(so.created_at)}</>}
        actions={<span className="rounded-full bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-800 ring-1 ring-brand-200">{SO_STATUS_LABEL[so.status]}</span>} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Orçamento</h2>
            <SoItemsTable items={itemList} discountCents={so.discount_cents} soId={so.id} editable={!closed} />
            {!closed && (
              <details className="mt-4 rounded-xl ring-1 ring-slate-200">
                <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-brand-700">Adicionar item</summary>
                <div className="border-t border-slate-100 p-4">
                  <ActionForm action={addSoItem} submitLabel="Adicionar ao orçamento">
                    <input type="hidden" name="id" value={so.id} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Tipo" htmlFor="kind"><Select id="kind" name="kind"><option value="labor">Serviço / mão de obra</option><option value="part">Peça</option></Select></Field>
                      <Field label="Item do plano de manutenção" htmlFor="catalog_id" hint="Opcional: vincula ao plano preventivo do veículo.">
                        <Select id="catalog_id" name="catalog_id" defaultValue=""><option value="">Nenhum</option>{catalogList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
                      </Field>
                      <div className="sm:col-span-2"><Field label="Descrição" htmlFor="description" required><Input id="description" name="description" required maxLength={200} /></Field></div>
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
              <div className="mt-5 border-t border-slate-100 pt-4">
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
            <h2 className="mb-3 font-semibold">Diagnóstico e prazo</h2>
            {so.requested_services && <p className="mb-3 text-sm"><span className="text-slate-500">Solicitado pelo cliente:</span> {so.requested_services}</p>}
            <ActionForm action={updateSoDetails} submitLabel="Salvar" variant="secondary">
              <input type="hidden" name="id" value={so.id} />
              <fieldset disabled={closed} className="space-y-4">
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
            </ActionForm>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            {(["check_in", "check_out"] as const).map((kind) => {
              const ck = ckList.find((c) => c.kind === kind);
              return (
                <Card key={kind} className="p-5">
                  <h2 className="mb-3 font-semibold">{CHECKLIST_KIND_LABEL[kind]}</h2>
                  {ck && <ChecklistView checklist={ck} />}
                  {!closed && !ck?.customer_confirmed_at && (
                    <details className="mt-3 rounded-xl ring-1 ring-slate-200" open={!ck}>
                      <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-brand-700">{ck ? "Editar checklist" : "Preencher checklist"}</summary>
                      <div className="border-t border-slate-100 p-4">
                        <ActionForm action={saveChecklist} submitLabel="Salvar checklist" variant="secondary">
                          <input type="hidden" name="id" value={so.id} /><input type="hidden" name="kind" value={kind} />
                          <div className="grid grid-cols-2 gap-3">
                            <Field label="Km" htmlFor={`km-${kind}`}><Input id={`km-${kind}`} name="km" inputMode="numeric" className="num" defaultValue={ck?.km ?? (kind === "check_in" ? so.entry_km ?? "" : "")} /></Field>
                            <Field label="Combustível (%)" htmlFor={`fuel-${kind}`}><Input id={`fuel-${kind}`} name="fuel_level" type="number" min={0} max={100} step={5} className="num" defaultValue={ck?.fuel_level ?? ""} /></Field>
                          </div>
                          {CHECKLIST_TEMPLATE.map(({ section, items: labels }) => (
                            <fieldset key={section} className="space-y-2">
                              <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">{section}</legend>
                              {labels.map((label, idx) => {
                                const prev = ck?.checklist_items.find((i) => i.section === section && i.label === label);
                                const key = `${section}::${idx}`;
                                return (
                                  <div key={key} className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
                                    <label htmlFor={`s-${kind}-${key}`}>{label}</label>
                                    <Select id={`s-${kind}-${key}`} name={`s:${key}`} defaultValue={prev?.status ?? "ok"} className="w-36">
                                      {Object.entries(CHECKLIST_ITEM_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                    </Select>
                                    <Input aria-label={`Observação: ${label}`} name={`n:${key}`} placeholder="Observação (opcional)" defaultValue={prev?.note ?? ""} className="col-span-2 min-h-9 py-1.5 text-xs" />
                                  </div>
                                );
                              })}
                            </fieldset>
                          ))}
                          <Field label="Observações gerais" htmlFor={`notes-${kind}`}><Textarea id={`notes-${kind}`} name="notes" defaultValue={ck?.notes ?? ""} className="min-h-16" /></Field>
                        </ActionForm>
                      </div>
                    </details>
                  )}
                  {!ck && closed && <p className="text-sm text-slate-500">Não preenchido.</p>}
                </Card>
              );
            })}
          </div>

          <ChatPanel supabase={w.supabase} serviceOrderId={so.id} userId={w.user.id} otherLabel="Cliente" back={back} closed={closed} />
        </div>

        <div className="space-y-6">
          <Card className="p-5 text-sm">
            <h2 className="mb-3 font-semibold">Cliente e veículo</h2>
            <p className="font-medium">{so.workshop_customers?.name ?? "—"}</p>
            {so.workshop_customers?.phone && <p><a className="num text-brand-700 underline" href={`tel:${so.workshop_customers.phone}`}>{so.workshop_customers.phone}</a></p>}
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
              <h2 className="mb-3 font-semibold">Andamento</h2>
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
              <h2 className="mb-1 font-semibold">Entregar veículo</h2>
              <p className="mb-3 text-sm text-slate-600">Registra os itens aprovados ({formatBRL(approvedItems.reduce((s, i) => s + Math.round(Number(i.quantity) * i.unit_price_cents), 0) - so.discount_cents)}) no histórico do cliente e atualiza o plano de manutenção.</p>
              <ActionForm action={deliverServiceOrder} submitLabel="Confirmar entrega" pendingText="Registrando…">
                <input type="hidden" name="id" value={so.id} />
                <Field label="Km de saída" htmlFor="exit_km" required><Input id="exit_km" name="exit_km" inputMode="numeric" className="num" defaultValue={Math.max(so.entry_km ?? 0, so.vehicles?.current_km ?? 0) || ""} required /></Field>
                <details className="text-sm">
                  <summary className="cursor-pointer text-brand-700">Marcar outros itens do plano realizados</summary>
                  <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                    {catalogList.map((c) => <label key={c.id} className="flex items-center gap-2"><input type="checkbox" name="catalog_ids" value={c.id} className="size-4" defaultChecked={approvedItems.some((i) => i.catalog_id === c.id)} /> {c.name}</label>)}
                  </div>
                </details>
              </ActionForm>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Garantias</h2>
            {(warranties ?? []).length === 0 ? <p className="mb-3 text-sm text-slate-500">Nenhuma garantia registrada.</p> : (
              <ul className="mb-3 space-y-1.5 text-sm">
                {((warranties ?? []) as { id: string; part_name: string; manufacturer: string | null; installed_at: string; warranty_until: string | null; km_limit: number | null }[]).map((g) => (
                  <li key={g.id}><strong>{g.part_name}</strong>{g.manufacturer && ` (${g.manufacturer})`} · até <span className="num">{g.warranty_until ? formatDate(g.warranty_until) : "—"}{g.km_limit ? ` ou ${formatKm(g.km_limit)}` : ""}</span></li>
                ))}
              </ul>
            )}
            {so.status !== "canceled" && (
              <details className="rounded-xl ring-1 ring-slate-200">
                <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-brand-700">Registrar garantia</summary>
                <div className="border-t border-slate-100 p-4">
                  <ActionForm action={addWarranty} submitLabel="Registrar" variant="secondary">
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
                  </ActionForm>
                </div>
              </details>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Histórico de status</h2>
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
