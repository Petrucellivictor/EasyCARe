import Link from "next/link";
import { Camera, FileCheck2, ScrollText } from "lucide-react";
import { VERIFIED_SHORT, yearsLabel, type ListingCardData } from "@/lib/listings";
import { FUEL_LABEL } from "@/lib/labels";
import { formatBRL } from "@/lib/format";
import { formatUsage } from "@/lib/usage";
import { CompareToggle } from "./CompareControls";
import { FavoriteButton } from "./FavoriteButton";
import { ListingImage } from "./ListingImage";

export function ListingCard({ l, base, favorite, loggedIn }: { l: ListingCardData; base: string; favorite: boolean; loggedIn: boolean }) {
  return (
    <article className="card card-hover relative flex flex-col overflow-hidden">
      <div className="relative">
        <ListingImage photoId={l.cover_photo_id} type={l.vehicle_type} alt="" className="aspect-[3/2]" />
        <div className="absolute top-3 right-3"><FavoriteButton id={l.id} title={l.title} initial={favorite} loggedIn={loggedIn} /></div>
        {l.is_demo && <span className="absolute top-3 left-3 rounded-full bg-accent-500 px-2.5 py-1 text-[13px] font-bold text-brand-950">DEMO</span>}
        {l.photo_count > 1 && <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-[#0e1a2b]/75 px-2 py-0.5 text-[13px] font-semibold text-white"><Camera className="size-3.5" aria-hidden /><span className="num">{l.photo_count}</span><span className="sr-only">fotos</span></span>}
      </div>
      <div className="flex flex-1 flex-col p-4 pb-2 sm:px-5">
        <h3 className="line-clamp-2 font-display text-lg leading-snug font-semibold">
          <Link href={`${base}/${l.id}`} className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-500">{l.title}</Link>
        </h3>
        <p className="num mt-2 flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[28px] leading-none font-bold">{formatBRL(l.price_cents).replace(/,00$/, "")}</span>
          <span className="text-lg leading-none font-semibold">{formatUsage(l.current_km, l.vehicle_type)}</span>
        </p>
        <p className="mt-2 text-[15px] text-slate-600"><span className="num">{yearsLabel(l)}</span>{l.fuel ? ` · ${FUEL_LABEL[l.fuel]}` : ""} · {l.city}, {l.state}</p>
        {(l.is_verified || l.has_history) && (
          <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-accent-700">
            {l.is_verified && <li className="inline-flex items-center gap-1.5"><FileCheck2 className="size-4" aria-hidden /> {VERIFIED_SHORT}</li>}
            {l.has_history && <li className="inline-flex items-center gap-1.5"><ScrollText className="size-4" aria-hidden /> Com histórico</li>}
          </ul>
        )}
        <div className="mt-auto -ml-3 pt-1.5"><CompareToggle id={l.id} title={l.title} /></div>
      </div>
    </article>
  );
}
