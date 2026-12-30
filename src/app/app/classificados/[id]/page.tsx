import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext } from "@/lib/auth";
import { isUuid } from "@/lib/listings";
import { getListing } from "@/lib/listings-server";
import { PageHeader } from "@/components/ui/primitives";
import { ListingDetail } from "@/components/listing/ListingDetail";

export const metadata: Metadata = { title: "Anúncio" };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const data = isUuid(id) ? await getListing(ctx.supabase, id) : null;
  if (!data) notFound();
  const { data: fav } = await ctx.supabase.from("listing_favorites").select("listing_id").eq("listing_id", id).maybeSingle();
  return (
    <>
      <PageHeader eyebrow={<Link href="/app/classificados" className="-my-3 inline-flex min-h-11 items-center hover:underline">Classificados</Link>} title={data.detail.title} />
      <ListingDetail l={data.detail} history={data.history} base="/app/classificados" raisedBar
        viewer={{ loggedIn: true, favorite: Boolean(fav), name: ctx.profile?.full_name ?? "", contact: ctx.profile?.phone ?? ctx.user.email ?? "" }} />
    </>
  );
}
