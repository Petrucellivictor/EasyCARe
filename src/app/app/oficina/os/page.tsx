import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { SO_STATUS_LABEL } from "@/lib/labels";
import { formatDate, formatPlate, vehicleLabel } from "@/lib/format";
import { fetchPage } from "@/lib/paginate";
import { Pager, pageHref } from "@/components/ui/Pager";
import type { ServiceOrderStatus } from "@/lib/types";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Ordens de serviço" };

const PAGE = 100;
interface OrderRow {
  id: string; number: number; status: ServiceOrderStatus; created_at: string; workshop_customers: { name: string } | null;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null } | null;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ ver?: string; p?: string }> }) {
  const { ver, p } = single(await searchParams);
  const closed = ver === "encerradas";
  const w = await requireWorkshop();
  const found = await fetchPage<OrderRow>(p, PAGE, (from, to) => {
    const q = w.supabase.from("service_orders")
      .select("id, number, status, created_at, entry_km, workshop_customers(name), vehicles(make_name, model_name, model_year, plate)", { count: "exact" }).eq("workshop_id", w.workshop.id);
    return (closed ? q.in("status", ["delivered", "canceled"]) : q.not("status", "in", "(delivered,canceled)")).order("number", { ascending: false }).range(from, to).returns<OrderRow[]>();
  });
  const list = found.rows;
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Ordens de serviço"
        actions={<><LinkButton variant="secondary" href={closed ? "/app/oficina/os" : "/app/oficina/os?ver=encerradas"}>{closed ? "Ver abertas" : "Ver encerradas"}</LinkButton>
          <LinkButton href="/app/oficina/os/nova"><Plus className="size-4" /> Nova OS</LinkButton></>} />
      {list.length === 0 ? <EmptyState icon={<ClipboardList className="size-6" />} title={closed ? "Nenhuma OS encerrada" : "Nenhuma OS em aberto"}
        description="A OS é aberta para veículos cujo proprietário autorizou sua oficina (ao agendar pelo EasyCARe)." /> : (
        <Card className="overflow-x-auto" role="region" aria-label="Ordens de serviço" tabIndex={0}>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-3">OS</th><th className="px-4 py-3">Veículo</th><th className="px-4 py-3">Cliente</th><th className="px-4 py-3">Abertura</th><th className="px-4 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {list.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3"><Link href={`/app/oficina/os/${s.id}`} className="num inline-flex min-h-11 min-w-11 items-center font-semibold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">#{s.number}</Link></td>
                  <td className="px-4 py-3">{s.vehicles ? vehicleLabel(s.vehicles) : "—"} <span className="num text-slate-500">{formatPlate(s.vehicles?.plate)}</span></td>
                  <td className="px-4 py-3">{s.workshop_customers?.name ?? "—"}</td>
                  <td className="num px-4 py-3">{formatDate(s.created_at)}</td>
                  <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{SO_STATUS_LABEL[s.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/os", { ver: closed ? "encerradas" : undefined }, n)} />
    </>
  );
}
