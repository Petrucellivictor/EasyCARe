import { fetchPage } from "@/lib/paginate";
import type { Metadata } from "next";
import Link from "next/link";
import { Contact } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { Pager, pageHref } from "@/components/ui/Pager";
import { formatDate } from "@/lib/format";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Clientes da oficina" };

interface Customer { id: string; name: string; phone: string | null; email: string | null; created_at: string; service_orders: { id: string; number: number; created_at: string }[] }

const PAGE = 100;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; p?: string }> }) {
  const { q, p } = single(await searchParams);
  const w = await requireWorkshop();
  const term = (q ?? "").trim().replace(/[,%()]/g, "");
  const found = await fetchPage<Customer>(p, PAGE, (from, to) => {
    const query = w.supabase.from("workshop_customers").select("id, name, phone, email, created_at, service_orders(id, number, created_at)", { count: "exact" }).eq("workshop_id", w.workshop.id);
    return (term ? query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`) : query).order("name").order("id").range(from, to).returns<Customer[]>();
  });
  const list = found.rows;
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Clientes" description="Clientes são criados automaticamente ao abrir uma OS. Usamos só os dados necessários para o atendimento."
        actions={<LinkButton variant="secondary" href="/app/oficina/veiculos">Veículos atendidos</LinkButton>} />
      <form className="mb-4 max-w-md" role="search">
        <label htmlFor="q" className="sr-only">Buscar cliente</label>
        <input id="q" name="q" defaultValue={q ?? ""} placeholder="Buscar por nome, telefone ou e-mail"
          className="block min-h-11 w-full rounded-xl bg-panel px-3.5 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500 focus:outline-none" />
      </form>
      {list.length === 0 ? <EmptyState icon={<Contact className="size-6" />} title={term ? "Nenhum cliente encontrado" : "Nenhum cliente ainda"} /> : (
        <Card className="overflow-x-auto" role="region" aria-label="Clientes" tabIndex={0}>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-3">Nome</th><th className="px-4 py-3">Contato</th><th className="px-4 py-3">Cliente desde</th><th className="px-4 py-3">Ordens de serviço</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {list.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3">{c.phone && <a className="num -my-1.5 inline-flex min-h-11 items-center whitespace-nowrap text-brand-700 underline" href={`tel:${c.phone}`}>{c.phone}</a>}<div className="text-xs text-slate-500">{c.email}</div></td>
                  <td className="num px-4 py-3">{formatDate(c.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="-my-3 flex flex-wrap">
                      {c.service_orders.sort((a, b) => b.number - a.number).slice(0, 6).map((s) => <Link key={s.id} href={`/app/oficina/os/${s.id}`} className="group relative inline-flex min-h-11 min-w-11 items-center justify-center rounded px-0.5"><span className="sr-only">Ordem de serviço </span><span className="num rounded bg-slate-100 px-1.5 py-0.5 text-xs group-hover:bg-brand-50">#{s.number}</span></Link>)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/clientes", { q }, n)} />
    </>
  );
}
