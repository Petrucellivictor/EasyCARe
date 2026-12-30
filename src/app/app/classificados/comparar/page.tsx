import type { Metadata } from "next";
import Link from "next/link";
import { getContext } from "@/lib/auth";
import { parseCompareIds, type RawParams } from "@/lib/listings";
import { getPublishedListings } from "@/lib/listings-server";
import { PageHeader } from "@/components/ui/primitives";
import { ListingCompare } from "@/components/listing/ListingCompare";

export const metadata: Metadata = { title: "Comparar veículos" };

export default async function ComparePage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const [{ ids }, ctx] = await Promise.all([searchParams, getContext()]);
  const items = await getPublishedListings(ctx.supabase, parseCompareIds(ids));
  return (
    <>
      <PageHeader eyebrow={<Link href="/app/classificados" className="-my-3 inline-flex min-h-11 items-center hover:underline">Classificados</Link>} title="Comparar veículos" />
      <ListingCompare items={items} base="/app/classificados" />
    </>
  );
}
