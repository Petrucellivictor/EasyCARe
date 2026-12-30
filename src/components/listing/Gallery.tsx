"use client";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { photoUrl } from "./ListingImage";

const ARROW = "grid size-11 place-items-center rounded-full bg-[#0e1a2b]/70 text-white backdrop-blur transition hover:bg-[#0e1a2b]";

export function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const [i, setI] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const go = (d: number) => setI((n) => (n + d + photos.length) % photos.length);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") go(-1);
    if (e.key === "ArrowRight") go(1);
  };
  const arrows = photos.length > 1 && (
    <>
      <button type="button" onClick={() => go(-1)} aria-label="Foto anterior" className={`${ARROW} absolute top-1/2 left-3 -translate-y-1/2`}><ChevronLeft className="size-5" /></button>
      <button type="button" onClick={() => go(1)} aria-label="Próxima foto" className={`${ARROW} absolute top-1/2 right-3 -translate-y-1/2`}><ChevronRight className="size-5" /></button>
    </>
  );
  /* eslint-disable @next/next/no-img-element -- rota que assina a URL do bucket privado */
  return (
    <div onKeyDown={onKey} role="group" aria-label="Fotos do veículo">
      <div className="relative aspect-[4/3] overflow-hidden rounded-[22px] bg-rail sm:aspect-[16/10]">
        <img src={photoUrl(photos[i])} alt={`Foto ${i + 1} de ${photos.length}: ${title}`} className="size-full object-contain" fetchPriority="high" />
        {arrows}
        <span className="num absolute bottom-3 left-3 rounded-full bg-[#0e1a2b]/70 px-2.5 py-1 text-xs font-semibold text-white" aria-hidden>{i + 1}/{photos.length}</span>
        <button type="button" onClick={() => dialog.current?.showModal()} aria-label="Ampliar foto" className={`${ARROW} absolute right-3 bottom-3`}><Expand className="size-[18px]" /></button>
      </div>
      {photos.length > 1 && (
        <ul className="mt-3 flex gap-2 overflow-x-auto p-1 [scrollbar-width:thin]">
          {photos.map((p, n) => (
            <li key={p} className="shrink-0"><button type="button" onClick={() => setI(n)} aria-label={`Ver foto ${n + 1}`} aria-current={n === i ? "true" : undefined}
              className={`block h-14 w-[74px] overflow-hidden rounded-xl transition ${n === i ? "ring-[3px] ring-accent-500" : "opacity-70 hover:opacity-100"}`}>
              <img src={photoUrl(p)} alt="" loading="lazy" className="size-full object-cover" /></button></li>
          ))}
        </ul>
      )}
      <dialog ref={dialog} aria-label="Foto ampliada" className="m-0 h-dvh max-h-none w-dvw max-w-none bg-[#070d18]/95 p-0 backdrop:bg-black/60">
        <div className="relative grid size-full place-items-center">
          <img src={photoUrl(photos[i])} alt={`Foto ${i + 1} de ${photos.length}: ${title}`} className="max-h-dvh max-w-full object-contain" />
          {arrows}
          <form method="dialog"><button aria-label="Fechar" className={`${ARROW} absolute top-4 right-4`}><X className="size-5" /></button></form>
        </div>
      </dialog>
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
}
