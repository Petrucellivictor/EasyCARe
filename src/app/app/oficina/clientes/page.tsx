import { fetchPage } from "@/lib/paginate";
import type { Metadata } from "next";
import Link from "next/link";
import { Contact, Phone } from "lucide-react";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input } from "@/components/ui/form";
import { Pager, pageHref } from "@/components/ui/Pager";
import { isMissingObject, mustData } from "@/lib/db-result";
import { formatDate } from "@/lib/format";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Clientes da oficina" };

interface Customer { id: string; name: string; phone: string | null; email: string | null; org_id: string | null; erased_at: string | null; created_at: string; service_orders: { id: string; number: number; created_at: string }[] }

const PAGE = 100;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; p?: string; removido?: string; assumido?: string }> }) {
  const { q, p, removido, assumido } = single(await searchParams);
  const w = await requireWorkshop();
  const term = (q ?? "").trim().replace(/[,%()]/g, "");
  const found = await fetchPage<Customer>(p, PAGE, (from, to) => {
    const query = w.supabase.from("workshop_customers").select("id, name, phone, email, org_id, erased_at, created_at, service_orders(id, number, created_at)", { count: "exact" }).eq("workshop_id", w.workshop.id);
    return (term ? query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`) : query).order("name").order("id").range(from, to).returns<Customer[]>();
  });
  const list = found.rows;
  // Consulta à parte: a lista abre mesmo em um banco que ainda não tem os pedidos.
  const walkIns = list.filter((c) => c.org_id).map((c) => c.id);
  const claims = walkIns.length ? await w.supabase.from("walk_in_claims").select("customer_id").eq("status", "pending").in("customer_id", walkIns) : null;
  const asked = new Set(claims && !isMissingObject(claims.error) ? (mustData(claims, "pedidos dos clientes") as { customer_id: string }[]).map((k) => k.customer_id) : []);
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Clientes" description="Quem usa o app entra aqui ao abrir a OS. Quem não usa, você cadastra em um minuto."
        actions={<><LinkButton href="/app/oficina/clientes/novo">Cadastrar cliente</LinkButton><LinkButton variant="secondary" href="/app/oficina/veiculos">Veículos atendidos</LinkButton></>} />
      {removido && <div className="mb-5" role="status"><Notice tone="success">Dados do cliente removidos.</Notice></div>}
      {assumido && <div className="mb-5" role="status"><Notice tone="success">Veículos passados para a conta do cliente. As OS continuam aqui e ele responde pelo app.</Notice></div>}
      <form className="mb-5 flex max-w-xl gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar cliente</label>
        <Input id="q" name="q" defaultValue={q ?? ""} placeholder="Nome, telefone ou e-mail" />
        <button className={buttonClass("secondary", "min-h-12!")}>Buscar</button>
      </form>
      {list.length === 0 ? <EmptyState icon={<Contact />} title={term ? "Nenhum cliente encontrado" : "Nenhum cliente ainda"} description={term ? "Confira a escrita ou busque por telefone." : "Cadastre quem chega sem usar o app, ou abra a OS de um agendamento."}
        action={term ? <LinkButton variant="secondary" href="/app/oficina/clientes">Limpar a busca</LinkButton> : <LinkButton href="/app/oficina/clientes/novo">Cadastrar cliente</LinkButton>} /> : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-200" aria-label="Clientes">
            {list.map((c) => {
              const orders = [...c.service_orders].sort((a, b) => b.number - a.number);
              return (
                <li key={c.id} className="grid items-center gap-x-5 gap-y-1 px-4 py-3 max-md:grid-cols-[minmax(0,1fr)_minmax(0,auto)] sm:px-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
                  <div className="min-w-0 max-md:col-span-2"><p className="font-display text-lg leading-tight font-semibold">{c.org_id && !c.erased_at ? <Link href={`/app/oficina/clientes/${c.id}`} className="link inline-flex min-h-11 items-center">{c.name}</Link> : c.name}</p><p className="text-[15px] text-slate-600">Cliente desde <span className="num">{formatDate(c.created_at)}</span>{c.org_id && !c.erased_at && ", sem o app"}</p>{asked.has(c.id) && <p className="text-[15px] font-semibold">Pediu os veículos na própria conta</p>}</div>
                  <div className="min-w-0 text-[15px]">{c.phone && <a className="num link inline-flex min-h-11 items-center gap-2 whitespace-nowrap" href={`tel:${c.phone}`}><Phone className="size-4" aria-hidden />{c.phone}</a>}{c.email && <p className="truncate text-slate-600">{c.email}</p>}{!c.phone && !c.email && <p className="text-slate-600">Sem contato informado</p>}</div>
                  <div className="flex flex-wrap items-center justify-end gap-x-1 text-[15px] max-md:max-w-[42vw]">
                    {orders.length === 0 && <span className="text-slate-600">Sem ordens</span>}
                    {orders.slice(0, 6).map((s) => <Link key={s.id} href={`/app/oficina/os/${s.id}`} className="num inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] px-2 font-semibold text-brand-700 hover:bg-brand-50"><span className="sr-only">Ordem de serviço </span><span aria-hidden>OS&nbsp;</span>#{s.number}</Link>)}
                    {orders.length > 6 && <span className="text-slate-600">e mais <span className="num">{orders.length - 6}</span></span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Pager {...found} size={PAGE} href={(n) => pageHref("/app/oficina/clientes", { q }, n)} />
    </>
  );
}
