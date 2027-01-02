"use client";
import { useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Star, Trash2 } from "lucide-react";
import { FormError } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { MAX_LISTING_PHOTOS, MAX_PHOTO_BYTES } from "@/lib/listings";
import { orSessionError } from "@/lib/session-ended";
import { addPhoto, deletePhoto, reorderPhotos } from "@/app/app/classificados/actions";
import { sendLargeFiles } from "@/lib/uploads-client";
import { photoUrl } from "./ListingImage";

const MAX_SIDE = 1920;

/** Reduz fotos grandes no aparelho, para o envio ser rápido. O servidor confere o formato e tira os metadados. */
async function shrink(file: File): Promise<File> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1_500_000 && ["image/jpeg", "image/png", "image/webp"].includes(file.type)) { bmp.close(); return file; }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const g = canvas.getContext("2d");
  if (!g) { bmp.close(); return file; }
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
  return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
}

export function PhotoManager({ listingId, photos, editable }: { listingId: string; photos: string[]; editable: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const room = MAX_LISTING_PHOTOS - photos.length;

  function upload(files: File[]) {
    if (!files.length) return;
    start(async () => {
      setError(null);
      const errors: string[] = [];
      const list = files.slice(0, room);
      if (files.length > room) errors.push(`Só cabem mais ${room} ${room === 1 ? "foto" : "fotos"}; as outras não foram enviadas.`);
      for (const [i, f] of list.entries()) {
        setProgress(`Enviando ${i + 1} de ${list.length}…`);
        try {
          const small = await shrink(f);
          if (small.size > MAX_PHOTO_BYTES) { errors.push(`${f.name}: acima de 8 MB.`); continue; }
          const form = new FormData();
          form.set("photo", small);
          const sent = await sendLargeFiles(form, ([it]) => { if (it) setProgress(`Enviando ${i + 1} de ${list.length}, ${Math.floor((it.sent / it.size) * 100)}%`); });
          const r = sent.form ? await orSessionError(addPhoto(listingId, sent.form)) : { error: sent.items[0]?.error ?? sent.error };
          if (r?.error) errors.push(`${f.name}: ${r.error}`);
        } catch {
          errors.push(`${f.name}: não foi possível ler esta foto. Use JPG, PNG ou WEBP.`);
        }
      }
      setProgress(null);
      setError(errors.join(" ") || null);
      if (input.current) input.current.value = "";
    });
  }
  const run = (fn: () => Promise<{ error?: string } | undefined>) => start(async () => { setError(null); const r = await orSessionError(fn()); if (r?.error) setError(r.error); setConfirming(null); });
  const move = (i: number, to: number) => {
    const next = [...photos];
    next.splice(to, 0, ...next.splice(i, 1));
    run(() => reorderPhotos(listingId, next));
  };
  const ICON = "grid size-11 place-items-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-ink disabled:opacity-30";

  return (
    <div>
      {photos.length > 0 && (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p, i) => (
            <li key={p} className="overflow-hidden rounded-[10px] bg-slate-50 ring-1 ring-slate-200">
              <div className="relative aspect-[4/3]">
                {/* eslint-disable-next-line @next/next/no-img-element -- rota que assina a URL do bucket privado */}
                <img src={photoUrl(p)} alt={`Foto ${i + 1}${i === 0 ? ", capa do anúncio" : ""}`} loading="lazy" className="size-full object-cover" />
                {i === 0 && <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-accent-500 px-2 py-0.5 text-[13px] font-bold text-brand-950"><Star className="size-3 fill-current" aria-hidden /> Capa</span>}
              </div>
              {editable && (confirming === p ? (
                <div className="flex gap-1 p-1.5">
                  <button type="button" disabled={pending} onClick={() => run(() => deletePhoto(listingId, p))} className={buttonClass("danger", "flex-1 px-2 text-[13px]")}>Excluir</button>
                  <button type="button" onClick={() => setConfirming(null)} className={buttonClass("ghost", "px-2 text-[13px]")}>Voltar</button>
                </div>
              ) : (
                <div className="flex justify-between p-0.5">
                  <button type="button" disabled={pending || i === 0} onClick={() => move(i, i - 1)} aria-label={`Mover foto ${i + 1} para antes`} className={ICON}><ArrowLeft className="size-4" /></button>
                  <button type="button" disabled={pending || i === 0} onClick={() => move(i, 0)} aria-label={`Usar foto ${i + 1} como capa`} className={`${ICON} max-[360px]:hidden`}><Star className="size-4" /></button>
                  <button type="button" disabled={pending} onClick={() => setConfirming(p)} aria-label={`Excluir foto ${i + 1}`} className={ICON}><Trash2 className="size-4" /></button>
                  <button type="button" disabled={pending || i === photos.length - 1} onClick={() => move(i, i + 1)} aria-label={`Mover foto ${i + 1} para depois`} className={ICON}><ArrowRight className="size-4" /></button>
                </div>
              ))}
            </li>
          ))}
        </ol>
      )}
      {editable && room > 0 && (
        <label className={`flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 p-5 text-center transition-colors hover:border-accent-500 hover:bg-accent-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500 ${photos.length ? "mt-3" : ""} ${pending ? "pointer-events-none opacity-70" : ""}`}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!pending) upload([...e.dataTransfer.files]); }}>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={pending} className="sr-only" onChange={(e) => upload([...(e.target.files ?? [])])} />
          {progress ? <Loader2 className="size-6 animate-spin text-brand-700" aria-hidden /> : <ImagePlus className="size-6 text-brand-700" aria-hidden />}
          <span className="text-sm font-bold" aria-live="polite">{progress ?? (photos.length ? "Adicionar fotos" : "Escolher fotos")}</span>
          <span className="text-[13px] text-slate-600">JPG, PNG ou WEBP. Cabem mais <span className="num">{room}</span>.</span>
        </label>
      )}
      <div className="mt-3 empty:hidden"><FormError message={error} /></div>
      {editable && <p className="mt-3 text-[13px] text-slate-600">Retiramos a localização e outros dados gravados na foto. Evite mostrar a placa inteira e documentos.</p>}
    </div>
  );
}
