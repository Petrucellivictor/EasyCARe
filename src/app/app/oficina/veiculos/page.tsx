import type { Metadata } from "next";
import Link from "next/link";
import { CarFront } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input } from "@/components/ui/form";
import { Plate } from "@/components/vehicle/Plate";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { SO_STATUS_LABEL } from "@/lib/labels";
import { fetchPage } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import { formatDate, vehicleLabel } from "@/lib/format";
import type { WorkshopVehicle } from "@/lib/workshop-vehicles";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Veículos atendidos" };

const PAGE = 60;

export default async function WorkshopVehiclesPage({ searchParams }: { searchParams: Promise<{ q?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const w = await requireWorkshop();
  const found = await fetchPage<WorkshopVehicle>(sp.p, PAGE, (from, to) => w.supabase.rpc("workshop_vehicles", { p_ws: w.workshop.id, p_q: q || null }, { count: "exact" })
    .order("last_at", { ascending: false }).order("vehicle_id").range(from, to).then((r) => ({ ...r, data: r.data as WorkshopVehicle[] | null }))).catch(() => null);
  const list = found?.rows ?? [];
  return (
    <>
      <PageHeader eyebrow={<Link href="/app/oficina/clientes" className="inline-flex min-h-11 items-center hover:underline">Clientes</Link>} title="Veículos atendidos" description="Todo veículo que já teve ordem de serviço aqui, com o histórico feito pela sua oficina." />
      <form className="mb-5 flex max-w-xl gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar veículo</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Placa, modelo ou cliente" />
        <button className={buttonClass("primary", "min-h-12")}>Buscar</button>
      </form>
      {!found ? <Notice tone="error">Não foi possível carregar os veículos agora.</Notice> : list.length === 0 ? <EmptyState icon={<CarFront className="size-6" />} title={q ? "Nenhum veículo encontrado" : "Nenhum veículo atendido ainda"} description={q ? "Busque por outra placa, modelo ou cliente." : "Assim que você abrir a primeira ordem de serviço, o veículo aparece aqui."} /> : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((v) => (
            <li key={v.vehicle_id}>
              <Link href={`/app/oficina/veiculos/${v.vehicle_id}`} className="card card-hover flex h-full flex-col gap-3 p-5 text-sm">
                <span className="flex items-start justify-between gap-3"><span className="flex min-w-0 items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><VehicleTypeIcon type={v.vehicle_type} /></span><span className="min-w-0"><span className="block font-bold">{vehicleLabel(v)}</span><span className="block truncate text-slate-500">{v.customer_name ?? "Cliente"}</span></span></span><Plate plate={v.plate} size="sm" /></span>
                <span className="mt-auto border-t border-slate-200 pt-3 text-slate-600"><span className="num">{v.orders}</span> {v.orders === 1 ? "ordem de serviço" : "ordens de serviço"}{v.open_orders > 0 && <strong className="text-accent-700">, <span className="num">{v.open_orders}</span> em aberto</strong>}<span className="block text-xs text-slate-500">Última: OS <span className="num">{v.last_number}</span>, {SO_STATUS_LABEL[v.last_status].toLowerCase()} em <span className="num">{formatDate(v.last_at)}</span></span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {found && <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/veiculos", { q }, n)} />}
    </>
  );
}
