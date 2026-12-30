import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { parseCompareIds, type RawParams } from "@/lib/listings";
import { getPublishedListings } from "@/lib/listings-server";
import { PageHeader } from "@/components/ui/primitives";
import { ListingCompare } from "@/components/listing/ListingCompare";

export const metadata: Metadata = { title: "Comparar veículos", robots: { index: false, follow: true } };

export default async function PublicComparePage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const items = await getPublishedListings(await createClient(), parseCompareIds((await searchParams).ids));
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader eyebrow={<Link href="/anuncios" className="-my-3 inline-flex min-h-11 items-center hover:underline">Veículos à venda</Link>} title="Comparar veículos" />
      <ListingCompare items={items} base="/anuncios" />
    </main>
  );
}
