import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/primitives";
import { TwinShot } from "@/components/twin/TwinShot";
import { Plate } from "@/components/vehicle/Plate";
import { vehicleLabel } from "@/lib/format";
import { waitLabel } from "@/lib/inbox";
import type { FuelType, ServiceOrderStatus, VehicleType } from "@/lib/types";
import { dueLabel, YARD } from "./order-stage";
import { SoStatus } from "./SoStatus";

export interface YardOrder {
  id: string; number: number; status: ServiceOrderStatus; created_at: string; estimated_completion: string | null;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType; fuel: FuelType | null } | null;
  workshop_customers: { name: string } | null;
  /** Só a última mudança de status. */
  service_order_status_history: { created_at: string }[];
}
const PER_COLUMN = 8;
const since = (o: YardOrder) => o.service_order_status_history[0]?.created_at ?? o.created_at;

/** Quadro do pátio: uma coluna por situação. No celular, uma seção embaixo da outra. */
export function Yard({ orders, total }: { orders: YardOrder[]; total: number }) {
  const columns = YARD.map((c) => ({ ...c, list: orders.filter((o) => c.statuses.includes(o.status)).sort((a, b) => since(a).localeCompare(since(b))) }));
  return (
    <section aria-labelledby="patio">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="patio" className="text-[22px] font-bold">Pátio{total > 0 && <span className="num ml-2 text-slate-600">{total}</span>}</h2>
        <Link href="/app/oficina/os" className="link inline-flex min-h-11 items-center text-[15px]">Ver todas as ordens</Link>
      </div>
      {orders.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title="Nenhuma OS em aberto" description="Quando um veículo chegar, abra a ordem de serviço. Ele aparece aqui e muda de coluna conforme o serviço anda." />
      ) : (
        <Card className="grid gap-px overflow-hidden bg-slate-200! md:grid-cols-2 xl:grid-cols-4">
          {columns.map((c) => (
            <div key={c.title} className={`bg-panel ${c.list.length === 0 ? "max-md:hidden" : ""}`}>
              <h3 className="flex items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 text-[17px] font-bold">{c.title}<span className="num text-slate-600">{c.list.length}</span></h3>
              {c.list.length === 0 ? <p className="px-4 py-5 text-[15px] text-slate-600">{c.empty}</p> : (
                <ul className="divide-y divide-slate-200">
                  {c.list.slice(0, PER_COLUMN).map((o) => <YardRow key={o.id} order={o} />)}
                  {c.list.length > PER_COLUMN && <li><Link href="/app/oficina/os" className="flex min-h-12 items-center px-4 text-[15px] font-semibold text-brand-700 hover:bg-slate-50 focus-visible:-outline-offset-2">E mais&nbsp;<span className="num">{c.list.length - PER_COLUMN}</span>&nbsp;na lista completa</Link></li>}
                </ul>
              )}
            </div>
          ))}
        </Card>
      )}
      {total > orders.length && <p className="mt-2 text-[15px] text-slate-600">O quadro mostra as <span className="num">{orders.length}</span> ordens mais recentes.</p>}
    </section>
  );
}

function YardRow({ order: o }: { order: YardOrder }) {
  const due = dueLabel(o.estimated_completion, o.status);
  return (
    <li>
      <Link href={`/app/oficina/os/${o.id}`} className="block px-4 py-3.5 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2">
        <span className="flex items-center justify-between gap-2"><Plate plate={o.vehicles?.plate} hull={o.vehicles?.hull_registration} type={o.vehicles?.vehicle_type} /><span className="num text-[15px] font-semibold text-slate-600">OS {o.number}</span></span>
        {o.vehicles && <TwinShot type={o.vehicles.vehicle_type} electric={o.vehicles.fuel === "electric"} className="mt-1 h-24 w-full" />}
        <span className="mt-1 block font-display text-[17px] leading-tight font-semibold">{o.vehicles ? vehicleLabel(o.vehicles) : "Veículo"}</span>
        {o.workshop_customers && <span className="block truncate text-[15px] text-slate-600">{o.workshop_customers.name}</span>}
        <span className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[15px]"><SoStatus status={o.status} /><span className="num text-slate-600">{waitLabel(since(o))}</span></span>
        {due && <span className={`num mt-0.5 block text-[15px] ${due.late ? "font-semibold text-status-overdue-ink" : "text-slate-600"}`}>{due.text}</span>}
      </Link>
    </li>
  );
}
