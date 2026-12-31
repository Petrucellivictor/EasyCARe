import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { filtersToQuery, filtersToRpc, parseFilters, type RawParams } from "@/lib/listings";
import { favoriteIds, searchListings } from "@/lib/listings-server";
import { PageHeader, buttonClass } from "@/components/ui/primitives";
import { ListingExplorer } from "@/components/listing/ListingExplorer";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";

export async function generateMetadata({ searchParams }: { searchParams: Promise<RawParams> }): Promise<Metadata> {
  const f = parseFilters(await searchParams);
  const what = f.q || (f.tipo ? VEHICLE_TYPE_LABEL[f.tipo] : "Veículos");
  const where = [f.cidade, f.uf].filter(Boolean).join(", ");
  return {
    title: `${what} à venda${where ? ` em ${where}` : ""}`,
    description: "Carros, motos e utilitários à venda com documentos analisados pela equipe do EasyCARe e, quando o dono autoriza, com o histórico de manutenção.",
    alternates: { canonical: `${env.appUrl}/anuncios` },
    robots: filtersToQuery(f) ? { index: false, follow: true } : undefined,
  };
}

export default async function PublicListingsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const f = parseFilters(await searchParams);
  const [supabase, user] = await Promise.all([createClient(), getSessionUser().catch(() => null)]);
  const [{ cards, total }, favs] = await Promise.all([searchListings(supabase, filtersToRpc(f)), user ? favoriteIds(supabase) : Promise.resolve([])]);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader title="Veículos à venda" description="A equipe do EasyCARe analisa os documentos antes de publicar. Quando o dono autoriza, você também vê o histórico de manutenção."
        actions={<Link href="/app/classificados/novo" className={buttonClass("accent")}>Anunciar meu veículo</Link>} />
      <ListingExplorer base="/anuncios" filters={f} cards={cards} total={total} favorites={new Set(favs)} loggedIn={Boolean(user)} raisedBar={false} />
    </main>
  );
}
