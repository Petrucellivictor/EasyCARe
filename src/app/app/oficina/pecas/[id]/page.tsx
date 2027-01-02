import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { canReceive, requireWorkshop } from "@/lib/workshop";
import { Card, Notice } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Pager, pageHref } from "@/components/ui/Pager";
import { MovePartForm } from "@/components/workshop/MovePartForm";
import { PartForm } from "@/components/workshop/PartForm";
import { mustData } from "@/lib/db-result";
import { formatBRL, formatDateTime } from "@/lib/format";
import { fetchPage } from "@/lib/paginate";
import { formatDelta, formatQty, MOVE_LABEL, partDetail, type MoveKind, type PartRow } from "@/lib/parts";
import { single } from "@/lib/search-params";
import { togglePart } from "../actions";

export const metadata: Metadata = { title: "Peça" };
interface Move { id: string; kind: MoveKind; delta: number; balance: number; created_at: string; created_by: string | null; service_order_id: string | null; service_orders: { number: number } | null }

export default async function PartPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nova?: string; p?: string }> }) {
  const { id } = await params, sp = single(await searchParams);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const w = await requireWorkshop();
  const edit = canReceive(w.wsRole);
  const partRes = await w.supabase.rpc("workshop_parts_list", { p_ws: w.workshop.id }).eq("id", id).maybeSingle();
  const part = partRes.error ? mustData(partRes, "peça") as PartRow : partRes.data as PartRow | null;
  if (!part) notFound();
  const [moves, catalog, { data: team }] = await Promise.all([
    fetchPage<Move>(sp.p, 30, (from, to) => w.supabase.from("workshop_part_moves").select("id, kind, delta, balance, created_at, created_by, service_order_id, service_orders(number)", { count: "exact" }).eq("part_id", id).order("created_at", { ascending: false }).order("id").range(from, to).then((r) => ({ ...r, data: r.data as unknown as Move[] | null }))),
    w.supabase.from("maintenance_catalog").select("id, name").eq("is_active", true).order("sort_order"),
    w.supabase.rpc("workshop_team", { p_ws: w.workshop.id }),
  ]);
  const people = new Map(((team ?? []) as { user_id: string; full_name: string | null }[]).map((t) => [t.user_id, t.full_name]));
  return (
    <>
      <Link href="/app/oficina/pecas" className="-mt-2 inline-flex min-h-11 items-center gap-1 text-[15px] font-medium text-slate-600 hover:text-ink"><ChevronLeft className="size-4" aria-hidden /> Estoque de peças</Link>
      <header className="mb-6 flex animate-fade-up flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0"><h1 className="text-[32px] leading-[1.05] font-bold sm:text-[40px]">{part.name}</h1>
          <p className="mt-1 text-slate-600">{[partDetail(part), part.location].filter(Boolean).join(", ")}{(partDetail(part) || part.location) && ", "}<span className="num">{formatBRL(part.price_cents)}</span>{!part.is_active && ", desativada"}</p></div>
        <dl className="flex gap-7">{([["Livres", part.free, part.low], ["Separadas", part.reserved, false], ["No total", part.quantity, false]] as const).map(([label, n, alert]) => <div key={label}><dt className="text-[15px] text-slate-600">{label}</dt><dd className={`num text-[32px] leading-none font-bold ${alert ? "text-status-overdue-ink" : ""}`}>{formatQty(n)}</dd></div>)}</dl>
      </header>
      {sp.nova && moves.total === 0 && <div className="mb-5"><Notice tone="success">Peça cadastrada. Informe agora quantas há na prateleira.</Notice></div>}
      {Number(part.quantity) < 0 ? <div className="mb-5"><Notice tone="warn">Saiu mais peça do que havia registrada. Conte a prateleira e registre a contagem.</Notice></div> 
        : Number(part.free) < 0 ? <div className="mb-5"><Notice tone="warn">Há mais peças separadas para OS do que no estoque. Hora de repor.</Notice></div>
        : part.low && <div className="mb-5"><Notice tone="warn">Abaixo do mínimo de {formatQty(part.min_quantity)}. Hora de repor.</Notice></div>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          {edit && part.is_active && (
            <Card className="p-5 sm:p-6"><h2 className="mb-3 text-[22px] font-bold">Movimentar</h2>
              <MovePartForm id={part.id} requestKey={randomUUID()} reserved={Number(part.reserved)} /></Card>
          )}
          <Card className="p-5 sm:p-6"><h2 className="mb-2 text-[22px] font-bold">Movimentações</h2>
            {moves.rows.length === 0 ? <p className="text-[15px] text-slate-600">Nenhuma ainda.</p> : (
              <ul className="divide-y divide-slate-200 text-[15px]">{moves.rows.map((m) => (
                <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2.5">
                  <span>{m.service_order_id && m.service_orders ? <Link href={`/app/oficina/os/${m.service_order_id}`} className="link inline-flex min-h-11 items-center font-semibold">Usada na OS #{m.service_orders.number}</Link> : <b className="font-semibold">{MOVE_LABEL[m.kind]}</b>}<span className="block text-slate-600"><span className="num">{formatDateTime(m.created_at)}</span>{m.created_by && people.get(m.created_by) && `, por ${people.get(m.created_by)}`}</span></span>
                  <span className="text-right"><span className="num block text-[19px] leading-tight font-bold">{formatDelta(m.delta)}</span><span className="text-slate-600">ficou <span className="num">{formatQty(m.balance)}</span></span></span>
                </li>))}</ul>
            )}
            <Pager page={moves.page} pages={moves.pages} size={30} total={moves.total} href={(n) => pageHref(`/app/oficina/pecas/${id}`, {}, n)} />
          </Card>
        </div>
        {edit && <Card className="p-5 sm:p-6"><h2 className="mb-4 text-[22px] font-bold">Cadastro</h2><PartForm part={part} catalog={mustData(catalog, "itens de manutenção") as { id: string; name: string }[]} />
          <ActionForm action={togglePart} submitLabel={part.is_active ? "Desativar peça" : "Reativar peça"} variant="ghost" className="mt-3" submitClassName="px-3!"><input type="hidden" name="id" value={part.id} /><input type="hidden" name="active" value={part.is_active ? "0" : "1"} /></ActionForm></Card>}
      </div>
    </>
  );
}
