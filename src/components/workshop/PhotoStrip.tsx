import { workshopFileHref } from "@/lib/workshop-links";

/** Miniaturas de fotos guardadas. O clique abre a original. */
export function PhotoStrip({ photos, urls, label, size = "size-20" }: { photos: string[]; urls: Map<string, string>; label: string; size?: string }) {
  if (photos.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={label}>
      {photos.map((p, i) => (
        <li key={p}>
          <a href={workshopFileHref(p)} target="_blank" rel="noreferrer" className={`grid place-items-center overflow-hidden rounded-[10px] bg-slate-100 text-center text-[13px] text-slate-600 ring-1 ring-slate-200 ${size}`}>
            {urls.has(p)
              // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
              ? <img src={urls.get(p)} alt={`${label}, foto ${i + 1}`} className="size-full object-cover" />
              : `Foto ${i + 1}`}
          </a>
        </li>
      ))}
    </ul>
  );
}
