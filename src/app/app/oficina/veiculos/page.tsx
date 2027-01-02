import type { Metadata } from "next";
import Link from "next/link";
import { CarFront, ChevronRight } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input } from "@/components/ui/form";
import { Plate } from "@/components/vehicle/Plate";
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
        <Input id="q" name="q" defaultValue={q} placeholder="Placa, inscrição, modelo ou cliente" />
        <button className={buttonClass("secondary", "min-h-12!")}>Buscar</button>
      </form>
      {!found ? <Notice tone="error">Não foi possível carregar os veículos agora.</Notice> : list.length === 0 ? <EmptyState icon={<CarFront />} title={q ? "Nenhum veículo encontrado" : "Nenhum veículo atendido ainda"} description={q ? "Busque por outra placa, modelo ou cliente." : "Assim que você abrir a primeira ordem de serviço, o veículo aparece aqui."} /> : (
        <ul className="card divide-y divide-slate-200 overflow-hidden">
          {list.map((v) => (
            <li key={v.vehicle_id}>
              <Link href={`/app/oficina/veiculos/${v.vehicle_id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 text-[15px] transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6 md:grid-cols-[104px_minmax(0,1.2fr)_minmax(0,1.2fr)_20px]">
                <Plate plate={v.plate} hull={v.hull_registration} type={v.vehicle_type} className="max-md:col-start-2 max-md:row-start-1" />
                <span className="min-w-0 max-md:col-start-1 max-md:row-start-1"><span className="block font-display text-lg leading-tight font-semibold">{vehicleLabel(v)}</span><span className="block truncate text-slate-600">{v.customer_name ?? "Cliente"}</span></span>
                <span className="min-w-0 max-md:col-span-2"><span className="block"><span className="num font-semibold">{v.orders}</span> {v.orders === 1 ? "ordem de serviço" : "ordens de serviço"}{v.open_orders > 0 && <strong>, <span className="num">{v.open_orders}</span> em aberto</strong>}</span><span className="block text-slate-600">Última: OS <span className="num">{v.last_number}</span>, {SO_STATUS_LABEL[v.last_status].toLowerCase()} em <span className="num">{formatDate(v.last_at)}</span></span></span>
                <ChevronRight className="size-4 text-slate-500 max-md:hidden" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {found && <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/veiculos", { q }, n)} />}
    </>
  );
}
