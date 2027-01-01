import { ScrollNav } from "@/components/ui/ScrollNav";
import type { Metadata } from "next";
import Link from "next/link";
import { Eye, Heart, MessageSquare, Plus, Tag } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { ListingCard } from "@/components/listing/ListingCard";
import { ListingExplorer } from "@/components/listing/ListingExplorer";
import { ListingImage } from "@/components/listing/ListingImage";
import { ListingStatusChip } from "@/components/listing/ListingStatusChip";
import { CompareBar } from "@/components/listing/CompareControls";
import { filtersToRpc, parseFilters, type ListingStatus, type RawParams } from "@/lib/listings";
import { favoriteIds, searchListings } from "@/lib/listings-server";
import { formatBRL, formatDay } from "@/lib/format";
import type { VehicleType } from "@/lib/types";
import { clearUnavailableFavorites } from "../actions";

export const metadata: Metadata = { title: "Classificados" };
const TABS = [["explorar", "Explorar"], ["favoritos", "Favoritos"], ["meus", "Meus anúncios"]] as const;
type Ctx = Awaited<ReturnType<typeof getContext>>;

export default async function ClassifiedsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const tab = TABS.find((t) => t[0] === sp.aba)?.[0] ?? "explorar";
  return (
    <>
      <PageHeader title="Classificados" description="Veículos à venda com documentos analisados pela equipe e histórico de manutenção quando o dono autoriza."
        actions={canManage(ctx.role) && <LinkButton href="/app/classificados/novo" variant="accent"><Plus className="size-4" aria-hidden /> Anunciar veículo</LinkButton>} />
      <ScrollNav label="Seções dos classificados" activeKey={tab} className="-mx-4 mb-6 px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1 rounded-[14px] bg-slate-100 p-1 sm:w-fit">
          {TABS.map(([id, label]) => (
            <li key={id}><Link href={id === "explorar" ? "/app/classificados" : `/app/classificados?aba=${id}`} aria-current={tab === id ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-[10px] px-4 text-sm font-medium transition-colors ${tab === id ? "bg-panel text-ink shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-ink"}`}>{label}</Link></li>
          ))}
        </ul>
      </ScrollNav>
      {tab === "explorar" && <Explore ctx={ctx} sp={sp} />}
      {tab === "favoritos" && <Favorites ctx={ctx} />}
      {tab === "meus" && <Mine ctx={ctx} />}
    </>
  );
}

async function Explore({ ctx, sp }: { ctx: Ctx; sp: RawParams }) {
  const f = parseFilters(sp);
  const [{ cards, total }, favs] = await Promise.all([searchListings(ctx.supabase, filtersToRpc(f)), favoriteIds(ctx.supabase)]);
  return <ListingExplorer base="/app/classificados" filters={f} cards={cards} total={total} favorites={new Set(favs)} loggedIn raisedBar />;
}

async function Favorites({ ctx }: { ctx: Ctx }) {
  const ids = await favoriteIds(ctx.supabase);
  const cards = [];
  for (let i = 0; i < ids.length; i += 48) cards.push(...(await searchListings(ctx.supabase, { p_ids: ids.slice(i, i + 48), p_limit: 48 })).cards);
  cards.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const gone = ids.length - cards.length;
  return (
    <>
      {gone > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-slate-100 px-4 py-2 text-sm text-slate-700">
          <span><span className="num font-semibold">{gone}</span> {gone === 1 ? "favorito saiu do ar" : "favoritos saíram do ar"} (vendido, pausado ou removido).</span>
          <ActionForm action={clearUnavailableFavorites} submitLabel="Tirar da lista" variant="ghost" />
        </div>
      )}
      {cards.length === 0 ? (
        <EmptyState icon={<Heart className="size-6" />} title="Nenhum favorito no ar" description="Toque no coração de um anúncio para guardar aqui." action={<LinkButton href="/app/classificados" variant="secondary">Explorar anúncios</LinkButton>} />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,248px),1fr))] gap-4">
          {cards.map((l) => <ListingCard key={l.id} l={l} base="/app/classificados" favorite loggedIn />)}
        </div>
      )}
      <CompareBar base="/app/classificados" raised />
    </>
  );
}

interface MineRow {
  id: string; title: string; price_cents: number; status: ListingStatus; city: string; state: string; is_demo: boolean; created_at: string; removal_reason: string | null;
  vehicles: { vehicle_type: VehicleType } | null; listing_photos: { id: string; position: number }[]; listing_verifications: { status: string; created_at: string }[];
}
async function Mine({ ctx }: { ctx: Ctx }) {
  const [{ data, error }, { data: statRows }] = await Promise.all([
    ctx.supabase.from("vehicle_listings")
      .select("id, title, price_cents, status, city, state, is_demo, created_at, removal_reason, vehicles(vehicle_type), listing_photos(id, position), listing_verifications(status, created_at)")
      .eq("org_id", ctx.org.id).order("created_at", { ascending: false }).limit(100),
    ctx.supabase.rpc("org_listing_stats", { p_org: ctx.org.id }),
  ]);
  if (error) throw new Error(error.message);
  const list = (data ?? []) as unknown as MineRow[];
  const stats = new Map(((statRows ?? []) as { listing_id: string; reveals: number; messages: number; unread: number; favorites: number }[]).map((s) => [s.listing_id, s]));
  if (list.length === 0) {
    return <EmptyState icon={<Tag className="size-6" />} title="Você ainda não anunciou" description="Escolha um veículo da garagem, envie as fotos e peça a análise dos documentos. O anúncio vai ao ar depois da aprovação."
      action={canManage(ctx.role) ? <LinkButton href="/app/classificados/novo">Anunciar veículo</LinkButton> : undefined} />;
  }
  return (
    <ul className="stagger space-y-3">
      {list.map((l) => {
        const s = stats.get(l.id);
        const cover = [...l.listing_photos].sort((a, b) => a.position - b.position)[0]?.id;
        const last = [...l.listing_verifications].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        const hint = l.status === "draft" ? (last?.status === "rejected" ? "Verificação recusada. Veja o motivo e envie de novo." : "Complete o anúncio e envie os documentos para análise.")
          : l.status === "pending_verification" ? "A equipe está analisando os documentos."
          : l.status === "removed" && l.removal_reason ? `Removido pela equipe: ${l.removal_reason}` : null;
        return (
          <li key={l.id}>
            <Card className="card-hover relative flex gap-4 p-3 sm:items-center sm:p-4">
              <ListingImage photoId={cover} type={l.vehicles?.vehicle_type ?? "other"} alt="" className="h-20 w-24 shrink-0 rounded-[14px] sm:h-24 sm:w-32" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><ListingStatusChip status={l.status} />{l.is_demo && <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-bold text-brand-950">DEMO</span>}
                  {(s?.unread ?? 0) > 0 && <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-bold text-brand-950"><span className="num">{s?.unread}</span> {s?.unread === 1 ? "mensagem nova" : "mensagens novas"}</span>}</div>
                <h3 className="mt-1.5 truncate font-bold"><Link href={`/app/classificados/meus/${l.id}`} className="after:absolute after:inset-0">{l.title}</Link></h3>
                <p className="mt-0.5 text-sm text-slate-600"><span className="num font-semibold text-ink">{formatBRL(l.price_cents)}</span> · {l.city}, {l.state}</p>
                {hint ? <p className="mt-1 text-[13px] text-slate-500">{hint}</p> : (
                  <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-500">
                    <span className="inline-flex items-center gap-1"><Eye className="size-3.5" aria-hidden /><span className="num">{s?.reveals ?? 0}</span> {s?.reveals === 1 ? "pessoa abriu" : "pessoas abriram"} o contato</span>
                    <span className="inline-flex items-center gap-1"><MessageSquare className="size-3.5" aria-hidden /><span className="num">{s?.messages ?? 0}</span> {s?.messages === 1 ? "mensagem" : "mensagens"}</span>
                    <span className="inline-flex items-center gap-1"><Heart className="size-3.5" aria-hidden /><span className="num">{s?.favorites ?? 0}</span> {s?.favorites === 1 ? "favorito" : "favoritos"}</span>
                  </p>
                )}
              </div>
              <span className="num hidden shrink-0 text-xs text-slate-500 sm:block">{formatDay(l.created_at)}</span>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
