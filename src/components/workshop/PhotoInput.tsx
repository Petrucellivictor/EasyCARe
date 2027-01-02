"use client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import { fileProblem, PHOTO_ACCEPT } from "@/lib/workshop-links";
import { shrinkImage } from "./image-tools";

interface Item { file: File; url: string }

/**
 * Escolha de fotos com prévia e remoção. As fotos são reduzidas no aparelho e
 * vão no campo `name` do formulário.
 */
export function PhotoInput({ name, max = 1, label, hint, compact = false }: { name: string; max?: number; label: string; hint?: string; compact?: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const live = useRef<Item[]>([]);

  const apply = (next: Item[]) => {
    const dt = new DataTransfer();
    next.forEach((i) => dt.items.add(i.file));
    if (field.current) field.current.files = dt.files;
    live.current = next;
    setItems(next);
  };
  useEffect(() => {
    const form = field.current?.form;
    const clear = () => { live.current.forEach((i) => URL.revokeObjectURL(i.url)); live.current = []; setItems([]); };
    form?.addEventListener("reset", clear);
    return () => { form?.removeEventListener("reset", clear); live.current.forEach((i) => URL.revokeObjectURL(i.url)); };
  }, []);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!chosen.length) return;
    const bad = chosen.map((f) => fileProblem(f, true)).find(Boolean) ?? null;
    const ok = chosen.filter((f) => !fileProblem(f, true));
    const room = max === 1 ? 1 : max - items.length;
    setProblem(bad ?? (ok.length > room ? `São no máximo ${max} fotos.` : null));
    setBusy(true);
    const ready = await Promise.all(ok.slice(0, room).map(async (f) => { const file = await shrinkImage(f); return { file, url: URL.createObjectURL(file) }; }));
    setBusy(false);
    if (max === 1) items.forEach((i) => URL.revokeObjectURL(i.url));
    if (ready.length) apply(max === 1 ? ready : [...items, ...ready]);
  }
  const remove = (i: number) => { URL.revokeObjectURL(items[i].url); apply(items.filter((_, k) => k !== i)); };

  const inputs = (
    <>
      <input ref={field} type="file" name={name} multiple={max > 1} className="hidden" tabIndex={-1} aria-hidden />
      <input ref={picker} type="file" accept={PHOTO_ACCEPT} multiple={max > 1} onChange={(e) => void pick(e)} className="hidden" tabIndex={-1} aria-hidden />
    </>
  );
  const thumb = (it: Item, i: number, size: string) => (
    <span key={it.url} className={`relative block overflow-hidden rounded-[10px] ring-1 ring-slate-200 ${size}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- prévia local */}
      <img src={it.url} alt={`Prévia da foto ${i + 1}`} className="size-full object-cover" />
      <button type="button" onClick={() => remove(i)} aria-label={`Remover foto ${i + 1}`} className="absolute inset-0 flex items-start justify-end p-1"><span className="grid size-6 place-items-center rounded-full bg-brand-950/80 text-white"><X className="size-3.5" /></span></button>
    </span>
  );

  if (compact) {
    return (
      <span className="flex shrink-0 items-center">
        {inputs}
        {items[0] ? thumb(items[0], 0, "size-11") : (
          <button type="button" onClick={() => picker.current?.click()} aria-label={label} title={problem ?? label} className={`grid size-11 place-items-center rounded-[10px] ring-1 ring-inset hover:bg-slate-50 ${problem ? "text-status-overdue-ink ring-red-200" : "text-slate-600 ring-slate-200"}`}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
          </button>
        )}
        <span role="status" className="sr-only">{problem}</span>
      </span>
    );
  }
  return (
    <div>
      {inputs}
      <span className="mb-1.5 block text-[15px] font-semibold text-slate-800">{label}</span>
      <div className="flex flex-wrap gap-2">
        {items.map((it, i) => thumb(it, i, "size-20"))}
        {items.length < max && (
          <button type="button" onClick={() => picker.current?.click()} disabled={busy} className="grid size-20 place-items-center rounded-[10px] border border-dashed border-slate-300 text-slate-600 transition-colors hover:border-brand-500 hover:text-brand-700">
            <span className="flex flex-col items-center gap-1 text-[13px] font-semibold">{busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />} {busy ? "Lendo" : "Adicionar"}</span>
          </button>
        )}
      </div>
      <p className={`mt-1.5 text-[13px] ${problem ? "text-status-overdue-ink" : "text-slate-600"}`} role={problem ? "alert" : undefined}>{problem ?? hint ?? `Até ${max} fotos.`}</p>
    </div>
  );
}
