import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { maskCnpj } from "@/lib/br-forms";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { Notice, buttonClass } from "@/components/ui/primitives";
import { APPROVAL_LABEL, CHECKLIST_ITEM_STATUS, SO_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatDateTime, formatPlate, itemTotalCents, todayIso, vehicleLabel } from "@/lib/format";
import { formatUsage, idLabel, isWatercraft, usageCopy, usageUnit } from "@/lib/usage";
import type { FuelType, ServiceOrderItem, ServiceOrderStatus, VehicleType } from "@/lib/types";
import { workshopFileLinks } from "@/lib/workshop-files";
import { CHECKLIST_COLUMNS, checklistPaths, type Checklist } from "./ChecklistView";
import { PrintButton } from "./PrintButton";
import { WARRANTY_COLUMNS, warrantyLimit, type WarrantyRow } from "./WarrantyList";

interface So {
  id: string; number: number; status: ServiceOrderStatus; entry_km: number | null; requested_services: string | null; diagnosis: string | null; recommended_services: string | null;
  discount_cents: number; created_at: string; estimated_completion: string | null;
  workshops: { name: string; legal_name: string | null; cnpj: string | null; phone: string | null; street: string | null; number: string | null; district: string | null; city: string | null; state: string | null } | null;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; color: string | null; vehicle_type: VehicleType; fuel: FuelType | null } | null;
  workshop_customers: { name: string; phone: string | null } | null;
}
export type DocumentKind = "recepcao" | "entrega";
export const isDocumentKind = (v: string): v is DocumentKind => v === "recepcao" || v === "entrega";

/** Documento de recepção ou de entrega, igual para cliente e oficina. RLS decide quem abre. */
export async function OrderDocument({ supabase, id, kind, back, customerName }: { supabase: SupabaseClient; id: string; kind: DocumentKind; back: string; customerName?: string | null }) {
  const { data } = await supabase.from("service_orders")
    .select("id, number, status, entry_km, requested_services, diagnosis, recommended_services, discount_cents, created_at, estimated_completion, workshops(name, legal_name, cnpj, phone, street, number, district, city, state), vehicles(make_name, model_name, model_year, plate, hull_registration, color, vehicle_type, fuel), workshop_customers(name, phone)")
    .eq("id", id).maybeSingle();
  const so = data as unknown as So | null;
  if (!so) notFound();
  const [{ data: cks }, { data: items }, { data: warranties }, { data: delivered }, { data: exitKm }] = await Promise.all([
    supabase.from("checklists").select(CHECKLIST_COLUMNS).eq("service_order_id", id).eq("kind", kind === "recepcao" ? "check_in" : "check_out"),
    supabase.from("service_order_items").select("*").eq("service_order_id", id).order("created_at"),
    supabase.from("warranties").select(WARRANTY_COLUMNS).eq("service_order_id", id).order("created_at"),
    supabase.from("service_order_status_history").select("created_at").eq("service_order_id", id).eq("to_status", "delivered").maybeSingle(),
    supabase.rpc("service_order_exit_km", { p_so: id }),
  ]);
  const ck = ((cks ?? []) as unknown as Checklist[])[0] ?? null;
  const urls = ck ? await workshopFileLinks(supabase, checklistPaths([ck])) : new Map<string, string>();
  const list = (items ?? []) as ServiceOrderItem[];
  const approved = list.filter((i) => i.approval_status === "approved");
  const total = Math.max(0, approved.reduce((n, i) => n + itemTotalCents(i), 0) - so.discount_cents);
  const guard = (warranties ?? []) as unknown as WarrantyRow[];
  const w = so.workshops;
  const type = so.vehicles?.vehicle_type ?? "other";
  const customer = so.workshop_customers?.name ?? customerName ?? ck?.signer_name ?? "Cliente";
  const sections = [...new Set((ck?.checklist_items ?? []).map((i) => i.section))];
  const photos = ck ? [...ck.checklist_photos.map((p) => ({ path: p.path, label: "Vista geral" })), ...ck.checklist_items.filter((i) => i.photo_path).map((i) => ({ path: i.photo_path as string, label: i.label }))] : [];
  const signature = ck?.signature_path ? urls.get(ck.signature_path) : null;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-2">
        <Link href={back} className={buttonClass("ghost")}>Voltar para a OS</Link>
        <PrintButton />
      </div>
      {!ck && <div className="no-print mb-4"><Notice tone="warn">O checklist de {kind === "recepcao" ? "entrada" : "saída"} ainda não foi preenchido. O documento sai sem a vistoria.</Notice></div>}
      <article className="rounded-xl bg-white p-6 text-[13px] leading-relaxed text-[#0b1220] ring-1 ring-slate-200 sm:p-9 print:rounded-none print:text-[12px] print:leading-snug print:p-0 print:ring-0" style={{ colorScheme: "light" }}>
        <header className="flex items-start justify-between gap-6 border-b-2 border-[#0e1a2b] pb-4">
          <div>
            <h1 className="text-xl font-bold">{kind === "recepcao" ? "Recepção do veículo" : "Entrega do veículo"}</h1>
            <p className="mt-1">Ordem de serviço <span className="num font-semibold">{so.number}</span>, {SO_STATUS_LABEL[so.status].toLowerCase()}</p>
            <p>{kind === "recepcao" ? <>Aberta em <span className="num">{formatDateTime(so.created_at)}</span></> : delivered ? <>Entregue em <span className="num">{formatDateTime(delivered.created_at as string)}</span></> : "Entrega ainda não registrada"}</p>
          </div>
          <div className="shrink-0"><Logo className="[&>span]:!text-[#0b1220] [&>span>span]:!text-[#0f766e]" /></div>
        </header>

        <section className="grid gap-5 border-b border-[#d6e4f2] py-4 print:py-2.5 sm:grid-cols-2 print:grid-cols-2">
          <div><h2 className="mb-1 font-bold">Oficina</h2>
            <p>{w?.name}</p>{w?.legal_name && <p>{w.legal_name}</p>}{w?.cnpj && <p>CNPJ <span className="num">{maskCnpj(w.cnpj)}</span></p>}
            <p>{[w?.street && `${w.street}${w.number ? `, ${w.number}` : ""}`, w?.district, w?.city, w?.state].filter(Boolean).join(", ")}</p>{w?.phone && <p className="num">{w.phone}</p>}</div>
          <div><h2 className="mb-1 font-bold">Cliente e veículo</h2>
            <p>{customer}</p>{so.workshop_customers?.phone && <p className="num">{so.workshop_customers.phone}</p>}
            <p>{so.vehicles ? vehicleLabel(so.vehicles) : "Veículo"}{so.vehicles?.color && `, ${so.vehicles.color}`}</p><p>{idLabel(type)} <span className="num font-semibold">{(isWatercraft(type) ? so.vehicles?.hull_registration : formatPlate(so.vehicles?.plate)) ?? "não informada"}</span></p>
            <p>{usageUnit(type) === "h" ? (kind === "recepcao" ? usageCopy(type).entry : usageCopy(type).exit) : kind === "recepcao" ? "Km de entrada" : "Km de saída"} <span className="num font-semibold">{formatUsage(kind === "recepcao" ? ck?.km ?? so.entry_km : (exitKm as number | null) ?? ck?.km, type)}</span>{ck?.fuel_level != null && <>, {so.vehicles?.fuel === "electric" ? "bateria" : "combustível"} <span className="num">{ck.fuel_level}%</span></>}</p></div>
        </section>

        {kind === "recepcao" ? (
          <section className="border-b border-[#d6e4f2] py-4 print:py-2.5"><h2 className="mb-1 font-bold">Pedido do cliente</h2><p className="whitespace-pre-line">{so.requested_services ?? "Não informado."}</p>
            {so.estimated_completion && <p className="mt-1">Previsão de conclusão: <span className="num">{formatDateTime(so.estimated_completion)}</span></p>}</section>
        ) : (
          <section className="border-b border-[#d6e4f2] py-4 print:py-2.5">
            <h2 className="mb-2 font-bold">Serviços e peças</h2>
            {list.length === 0 ? <p>Nenhum item no orçamento.</p> : (
              <table className="w-full border-collapse">
                <thead><tr className="border-b border-[#8a93a1] text-left"><th className="py-1.5 pr-2">Item</th><th className="py-1.5 pr-2">Situação</th><th className="py-1.5 pr-2 text-right">Qtd.</th><th className="py-1.5 text-right">Total</th></tr></thead>
                <tbody>{list.map((i) => (
                  <tr key={i.id} className="border-b border-[#e3effa] align-top"><td className="py-1.5 pr-2">{i.description}{(i.part_brand || i.part_reference) && <span className="block text-[13px] print:text-[11px] text-[#4a5361]">{[i.part_brand, i.part_reference && `ref. ${i.part_reference}`].filter(Boolean).join(", ")}</span>}</td>
                    <td className="py-1.5 pr-2">{APPROVAL_LABEL[i.approval_status]}</td><td className="num py-1.5 pr-2 text-right">{Number(i.quantity).toLocaleString("pt-BR")}</td><td className="num py-1.5 text-right">{i.approval_status === "approved" ? formatBRL(itemTotalCents(i)) : ""}</td></tr>
                ))}</tbody>
                <tfoot>{so.discount_cents > 0 && <tr><td colSpan={3} className="py-1 text-right">Desconto</td><td className="num py-1 text-right">{formatBRL(so.discount_cents)}</td></tr>}
                  <tr><td colSpan={3} className="py-1.5 text-right font-bold">Total aprovado</td><td className="num py-1.5 text-right font-bold">{formatBRL(total)}</td></tr></tfoot>
              </table>
            )}
            {so.diagnosis && <p className="mt-2"><strong>Diagnóstico:</strong> {so.diagnosis}</p>}
            {so.recommended_services && <p className="mt-1"><strong>Recomendado para o futuro:</strong> {so.recommended_services}</p>}
          </section>
        )}

        {kind === "entrega" && guard.length > 0 && (
          <section className="border-b border-[#d6e4f2] py-4 print:py-2.5"><h2 className="mb-1 font-bold">Garantias</h2>
            <ul>{guard.map((g) => <li key={g.id}>{g.part_name}{g.manufacturer && ` (${g.manufacturer})`}: válida <span className="num">{warrantyLimit(g, type)}</span>{g.conditions && `. ${g.conditions}`}</li>)}</ul></section>
        )}

        {ck && (
          <section className="border-b border-[#d6e4f2] py-4 print:py-2.5">
            <h2 className="mb-2 font-bold">Vistoria em <span className="num">{formatDateTime(ck.performed_at)}</span></h2>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 print:grid-cols-2">
              {sections.map((s) => (
                <div key={s} className="break-inside-avoid"><h3 className="font-semibold">{s}</h3>
                  <ul>{ck.checklist_items.filter((i) => i.section === s).map((i) => (
                    <li key={i.label} className="flex justify-between gap-3 border-b border-dotted border-[#c3d5e8] py-0.5"><span>{i.label}{i.note && <span className="block text-[13px] print:text-[11px] text-[#4a5361]">{i.note}</span>}</span><span className={i.status === "damaged" || i.status === "attention" ? "font-bold" : ""}>{CHECKLIST_ITEM_STATUS[i.status]}</span></li>
                  ))}</ul></div>
              ))}
            </div>
            {ck.notes && <p className="mt-3"><strong>Observações:</strong> {ck.notes}</p>}
            {photos.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 print:grid-cols-4">
                {photos.map((p) => urls.has(p.path) && (
                  <figure key={p.path} className="break-inside-avoid">
                    {/* eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL */}
                    <img src={urls.get(p.path)} alt={p.label} className="aspect-[4/3] w-full rounded object-cover" /><figcaption className="text-[13px] print:text-[11px] text-[#4a5361]">{p.label}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="grid break-inside-avoid gap-8 pt-6 print:pt-3 sm:grid-cols-2 print:grid-cols-2">
          <div className="flex flex-col justify-end text-center">
            <div className="h-20 print:h-14">{signature && (
              // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
              <img src={signature} alt={`Assinatura de ${ck?.signer_name ?? "cliente"}`} className="mx-auto h-full object-contain" />
            )}</div>
            <div className="border-t border-[#0b1220] pt-1"><p className="font-semibold">{ck?.signer_name || customer}</p><p className="text-[13px] print:text-[11px] text-[#4a5361]">{ck?.customer_confirmed_at ? `${signature ? "Assinado" : "Confirmado"} no EasyCARe em ${formatDateTime(ck.customer_confirmed_at)}` : "Assinatura do cliente"}</p></div>
          </div>
          <div className="flex flex-col justify-end text-center"><div className="h-20 print:h-14" /><div className="border-t border-[#0b1220] pt-1"><p className="font-semibold">{w?.name}</p><p className="text-[13px] print:text-[11px] text-[#4a5361]">Responsável pela oficina</p></div></div>
        </section>
        <p className="mt-6 text-[13px] print:text-[11px] print:mt-3 text-[#4a5361]">Emitido em <span className="num">{formatDate(todayIso())}</span> pelo EasyCARe com os dados registrados na OS. Não substitui a nota fiscal.</p>
      </article>
    </div>
  );
}
