import Link from "next/link";
import { Camera, FileCheck2, MapPin, ScrollText } from "lucide-react";
import { VERIFIED_SHORT, yearsLabel, type ListingCardData } from "@/lib/listings";
import { FUEL_LABEL } from "@/lib/labels";
import { formatBRL, formatKm } from "@/lib/format";
import { CompareToggle } from "./CompareControls";
import { FavoriteButton } from "./FavoriteButton";
import { ListingImage } from "./ListingImage";

export function ListingCard({ l, base, favorite, loggedIn }: { l: ListingCardData; base: string; favorite: boolean; loggedIn: boolean }) {
  return (
    <article className="card card-hover relative flex flex-col overflow-hidden">
      <div className="relative">
        <ListingImage photoId={l.cover_photo_id} type={l.vehicle_type} alt="" className="aspect-[4/3]" />
        <div className="absolute top-3 right-3"><FavoriteButton id={l.id} title={l.title} initial={favorite} loggedIn={loggedIn} /></div>
        {l.is_demo && <span className="absolute top-3 left-3 rounded-full bg-accent-500 px-2.5 py-1 text-xs font-bold text-brand-950">DEMO</span>}
        {l.photo_count > 1 && <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-[#0e1a2b]/75 px-2 py-0.5 text-xs font-semibold text-white"><Camera className="size-3.5" aria-hidden /><span className="num">{l.photo_count}</span><span className="sr-only">fotos</span></span>}
      </div>
      <div className="flex flex-1 flex-col p-4 pb-2">
        <div className="num text-[22px] leading-none font-semibold tracking-tight">{formatBRL(l.price_cents).replace(/,00$/, "")}</div>
        <h3 className="mt-2.5 line-clamp-2 text-[15px] leading-snug font-bold">
          <Link href={`${base}/${l.id}`} className="after:absolute after:inset-0 after:rounded-[18px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-500">{l.title}</Link>
        </h3>
        <p className="num mt-1.5 text-[13px] text-slate-600">{yearsLabel(l)} · {formatKm(l.current_km)}{l.fuel ? ` · ${FUEL_LABEL[l.fuel]}` : ""}</p>
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold">
          {l.is_verified && <span className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-1 text-accent-700"><FileCheck2 className="size-3.5" aria-hidden /> {VERIFIED_SHORT}</span>}
          {l.has_history && <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-brand-800"><ScrollText className="size-3.5" aria-hidden /> Com histórico</span>}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="flex min-w-0 items-center gap-1 text-[13px] text-slate-500"><MapPin className="size-4 shrink-0" aria-hidden /><span className="truncate">{l.city}, {l.state}</span></span>
          <CompareToggle id={l.id} title={l.title} />
        </div>
      </div>
    </article>
  );
}
