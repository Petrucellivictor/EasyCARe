import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardList, Plus } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/Tabs";
import { Plate } from "@/components/vehicle/Plate";
import { dueLabel } from "@/components/workshop/order-stage";
import { SoStatus } from "@/components/workshop/SoStatus";
import { formatDate, nowMs, vehicleLabel } from "@/lib/format";
import { fetchPage } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import type { ServiceOrderStatus, VehicleType } from "@/lib/types";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Ordens de serviço" };

const PAGE = 100;
interface OrderRow {
  id: string; number: number; status: ServiceOrderStatus; created_at: string; estimated_completion: string | null; workshop_customers: { name: string } | null;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType } | null;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ ver?: string; p?: string }> }) {
  const { ver, p } = single(await searchParams);
  const closed = ver === "encerradas";
  const w = await requireWorkshop();
  const found = await fetchPage<OrderRow>(p, PAGE, (from, to) => {
    const q = w.supabase.from("service_orders")
      .select("id, number, status, created_at, estimated_completion, workshop_customers(name), vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type)", { count: "exact" }).eq("workshop_id", w.workshop.id);
    return (closed ? q.in("status", ["delivered", "canceled"]) : q.not("status", "in", "(delivered,canceled)")).order("number", { ascending: false }).range(from, to).returns<OrderRow[]>();
  });
  const list = found.rows;
  const now = new Date(nowMs());
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Ordens de serviço"
        actions={<LinkButton href="/app/oficina/os/nova" className="lg:hidden"><Plus className="size-4" aria-hidden /> Nova OS</LinkButton>} />
      <Tabs label="Situação das ordens" active={closed ? "encerradas" : "abertas"} items={[
        { key: "abertas", href: "/app/oficina/os", label: "Abertas", count: closed ? null : found.total },
        { key: "encerradas", href: "/app/oficina/os?ver=encerradas", label: "Encerradas", count: closed ? found.total : null },
      ]} />
      {list.length === 0 ? <EmptyState icon={<ClipboardList />} title={closed ? "Nenhuma OS encerrada" : "Nenhuma OS em aberto"}
        description={closed ? "As ordens entregues ou canceladas ficam guardadas aqui." : "A OS é aberta para veículos cujo proprietário autorizou sua oficina (ao agendar pelo EasyCARe)."}
        action={closed ? undefined : <LinkButton variant="secondary" href="/app/oficina/agenda">Ver a agenda</LinkButton>} /> : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-200" aria-label="Ordens de serviço">
            {list.map((s) => {
              const due = dueLabel(s.estimated_completion, s.status, now);
              return (
                <li key={s.id}>
                  <Link href={`/app/oficina/os/${s.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3.5 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-5 md:grid-cols-[104px_minmax(0,1.4fr)_minmax(0,1.2fr)_104px_20px]">
                    <Plate plate={s.vehicles?.plate} hull={s.vehicles?.hull_registration} type={s.vehicles?.vehicle_type} className="max-md:col-start-2 max-md:row-start-1 max-md:justify-self-end" />
                    <span className="min-w-0 max-md:col-start-1 max-md:row-start-1">
                      <span className="block font-display text-lg leading-tight font-semibold">{s.vehicles ? vehicleLabel(s.vehicles) : "Veículo"}</span>
                      <span className="block truncate text-[15px] text-slate-600">{s.workshop_customers?.name ?? "Cliente"}</span>
                    </span>
                    <span className="min-w-0 text-[15px] max-md:col-start-1">
                      <SoStatus status={s.status} className="font-medium" />
                      {due && <span className={`num block ${due.late ? "font-semibold text-status-overdue-ink" : "text-slate-600"}`}>{due.text}</span>}
                    </span>
                    <span className="num text-right text-[15px] text-slate-600 max-md:self-start"><span className="block font-semibold text-ink">OS {s.number}</span>{formatDate(s.created_at)}</span>
                    <ChevronRight className="size-4 text-slate-500 max-md:hidden" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/os", { ver: closed ? "encerradas" : undefined }, n)} />
    </>
  );
}
