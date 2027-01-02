import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { formatBRL } from "@/lib/format";
import { formatUsage } from "@/lib/usage";
import { isUuid, yearsLabel } from "@/lib/listings";
import { getListing } from "@/lib/listings-server";
import { PageHeader } from "@/components/ui/primitives";
import { ListingDetail, type Viewer } from "@/components/listing/ListingDetail";
import { photoUrl } from "@/components/listing/ListingImage";

const load = cache(async (id: string) => (isUuid(id) ? getListing(await createClient(), id) : null));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const l = (await load(id))?.detail;
  if (!l) return { title: "Anúncio não disponível", robots: { index: false } };
  const v = l.vehicle;
  const description = `${v.make_name} ${v.model_name} ${yearsLabel(v)}, ${formatUsage(v.current_km, v.vehicle_type)}, por ${formatBRL(l.price_cents)} em ${l.city}, ${l.state}.`;
  const url = `${env.appUrl}/anuncios/${l.id}`;
  return {
    title: `${l.title} · ${formatBRL(l.price_cents)}`, description,
    alternates: { canonical: url },
    robots: l.status !== "published" || l.is_demo ? { index: false, follow: false } : undefined,
    openGraph: { type: "website", locale: "pt_BR", siteName: "EasyCARe", title: l.title, description, url, images: l.photos.length ? [`${env.appUrl}${photoUrl(l.photos[0])}`] : undefined },
  };
}

export default async function PublicListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, user] = await Promise.all([load(id), getSessionUser().catch(() => null)]);
  if (!data) notFound();
  const viewer: Viewer = { loggedIn: Boolean(user), favorite: false, name: "", contact: user?.email ?? "" };
  if (user) {
    const supabase = await createClient();
    const [{ data: fav }, { data: profile }] = await Promise.all([
      supabase.from("listing_favorites").select("listing_id").eq("listing_id", id).maybeSingle(),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle<{ full_name: string | null }>(),
    ]);
    viewer.favorite = Boolean(fav);
    viewer.name = profile?.full_name ?? "";
  }
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader eyebrow={<Link href="/anuncios" className="-my-3 inline-flex min-h-11 items-center hover:underline">Veículos à venda</Link>} title={data.detail.title} />
      <ListingDetail l={data.detail} history={data.history} viewer={viewer} base="/anuncios" raisedBar={false} />
    </main>
  );
}
