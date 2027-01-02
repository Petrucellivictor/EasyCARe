"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Columns3, X } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { useCompare } from "./compare-store";

export function CompareToggle({ id, title, variant = "card" }: { id: string; title: string; variant?: "card" | "button" }) {
  const { ids, full, toggle } = useCompare();
  const on = ids.includes(id);
  const blocked = full && !on;
  return (
    <button type="button" aria-pressed={on} disabled={blocked} onClick={() => toggle(id)} aria-label={`${on ? "Tirar da comparação" : "Comparar"}: ${title}`}
      title={blocked ? "Você já escolheu 3 anúncios" : undefined}
      className={variant === "button" ? buttonClass("secondary", on ? "ring-2 ring-accent-500" : "")
        : `relative z-10 inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-3 text-sm font-semibold transition-colors disabled:opacity-40 ${on ? "bg-accent-50 text-accent-700" : "text-slate-600 hover:bg-slate-100 hover:text-ink"}`}>
      {on ? <Check className="size-4" aria-hidden /> : <Columns3 className="size-4" aria-hidden />} {on ? "Comparando" : "Comparar"}
    </button>
  );
}

/** Barra fixa com os escolhidos. `raised` deixa espaço para o menu inferior do app no celular. */
export function CompareBar({ base, raised }: { base: string; raised: boolean }) {
  const { ids, clear } = useCompare();
  if (ids.length === 0) return null;
  return (
    <div role="region" aria-label="Comparação de anúncios" className={`pointer-events-none fixed inset-x-0 z-20 flex justify-center px-4 ${raised ? "bottom-24 lg:bottom-6 lg:pl-64" : "bottom-5"}`}>
      <div className="pointer-events-auto flex animate-fade-up items-center gap-3 rounded-xl bg-rail py-2 pr-2 pl-4 text-sm text-white shadow-2xl ring-1 ring-white/15">
        <span aria-live="polite"><span className="num font-semibold">{ids.length}</span> de 3 para comparar</span>
        {ids.length >= 2 ? <Link href={`${base}/comparar?ids=${ids.join(",")}`} className={buttonClass("accent")}>Comparar</Link> : <span className="text-white/60">escolha mais um</span>}
        <button type="button" onClick={clear} aria-label="Limpar comparação" className="grid size-11 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white"><X className="size-4" /></button>
      </div>
    </div>
  );
}

/** Na tela de comparação: tira uma coluna e atualiza o endereço. */
export function RemoveFromCompare({ id, base, shown, title }: { id: string; base: string; shown: string[]; title: string }) {
  const router = useRouter();
  const { ids, toggle } = useCompare();
  return (
    <button type="button" aria-label={`Tirar da comparação: ${title}`} className="grid size-11 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-ink"
      onClick={() => {
        if (ids.includes(id)) toggle(id);
        router.replace(`${base}/comparar?ids=${shown.filter((x) => x !== id).join(",")}`);
      }}><X className="size-4" /></button>
  );
}
