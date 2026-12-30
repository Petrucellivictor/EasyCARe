import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireWorkshop } from "@/lib/workshop";
import { Card, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { Plate } from "@/components/vehicle/Plate";
import { WARRANTY_COLUMNS, WarrantyList, type WarrantyRow } from "@/components/workshop/WarrantyList";
import { SO_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatKm, itemTotalCents, todayIso, vehicleLabel } from "@/lib/format";
import type { ServiceOrderStatus } from "@/lib/types";
import type { WorkshopVehicle } from "@/lib/workshop-vehicles";

export const metadata: Metadata = { title: "Veículo atendido" };
interface Order { id: string; number: number; status: ServiceOrderStatus; created_at: string; entry_km: number | null; discount_cents: number; diagnosis: string | null; recommended_services: string | null; service_order_items: { description: string; quantity: number; unit_price_cents: number; approval_status: string }[] }

export default async function WorkshopVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const w = await requireWorkshop();
  const [{ data }, { data: orders }, { data: warranties }] = await Promise.all([
    w.supabase.rpc("workshop_vehicles", { p_ws: w.workshop.id, p_q: null, p_vehicle: id }),
    w.supabase.from("service_orders").select("id, number, status, created_at, entry_km, discount_cents, diagnosis, recommended_services, service_order_items(description, quantity, unit_price_cents, approval_status)")
      .eq("workshop_id", w.workshop.id).eq("vehicle_id", id).order("created_at", { ascending: false }),
    w.supabase.from("warranties").select(WARRANTY_COLUMNS).eq("workshop_id", w.workshop.id).eq("vehicle_id", id).order("warranty_until"),
  ]);
  const v = ((data ?? []) as WorkshopVehicle[])[0];
  if (!v) notFound();
  const list = (orders ?? []) as unknown as Order[];
  const guard = (warranties ?? []) as unknown as WarrantyRow[];
  return (
    <>
      <PageHeader eyebrow={<Link href="/app/oficina/veiculos" className="hover:underline">Veículos atendidos</Link>} title={vehicleLabel(v)}
        description={<span className="flex flex-wrap items-center gap-3"><Plate plate={v.plate} size="sm" />{v.customer_name ?? "Cliente"}{v.customer_phone && <a className="num text-brand-700 underline" href={`tel:${v.customer_phone}`}>{v.customer_phone}</a>}</span>}
        actions={v.has_access ? <LinkButton href="/app/oficina/os/nova">Abrir ordem de serviço</LinkButton> : undefined} />
      {!v.has_access && <div className="mb-5"><Notice tone="info">O cliente não tem autorização ativa para a sua oficina. Você continua vendo o que foi feito aqui; para um novo serviço, ele precisa agendar.</Notice></div>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-bold">Serviços feitos aqui</h2>
          <ol className="space-y-5">
            {list.map((o) => {
              const ok = o.service_order_items.filter((i) => i.approval_status === "approved");
              const total = Math.max(0, ok.reduce((n, i) => n + itemTotalCents(i), 0) - o.discount_cents);
              return (
                <li key={o.id} className="border-l-2 border-accent-500 pl-4 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2"><Link href={`/app/oficina/os/${o.id}`} className="inline-flex min-h-11 items-center font-bold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">OS&nbsp;<span className="num">{o.number}</span></Link><span className="text-slate-500">{SO_STATUS_LABEL[o.status]}</span></div>
                  <p className="text-slate-600"><span className="num">{formatDate(o.created_at)}</span>, entrada com <span className="num">{formatKm(o.entry_km)}</span></p>
                  {ok.length > 0 && <p className="mt-1">{ok.map((i) => i.description).join(", ")}. <span className="num font-semibold">{formatBRL(total)}</span></p>}
                  {o.diagnosis && <p className="mt-1 text-slate-600">Diagnóstico: {o.diagnosis}</p>}
                  {o.recommended_services && <p className="mt-1 text-slate-600">Recomendado: {o.recommended_services}</p>}
                </li>
              );
            })}
          </ol>
        </Card>
        <Card className="p-5 sm:p-6"><h2 className="mb-4 text-lg font-bold">Garantias</h2>{guard.length === 0 ? <p className="text-sm text-slate-500">Nenhuma garantia registrada para este veículo.</p> : <WarrantyList rows={guard} today={todayIso()} />}</Card>
      </div>
    </>
  );
}
