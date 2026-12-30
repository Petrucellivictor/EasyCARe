"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/primitives";

/** Mostra a chave uma única vez, com cópia. */
export function SecretBox({ secret, title, note }: { secret: string; title: string; note: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(secret); setState("copied"); } catch { setState("failed"); }
  };
  return (
    <div role="status" className="animate-fade-up rounded-[18px] bg-rail p-5 text-white">
      <p className="font-bold">{title}</p>
      <p className="mt-1 text-sm text-white/70">{note}</p>
      <code className="num mt-4 block rounded-[12px] bg-black/35 p-3.5 text-[13px] leading-relaxed break-all text-[#7cc4f5] ring-1 ring-white/10 select-all" data-testid="secret">{secret}</code>
      <Button type="button" variant="accent" className="mt-4" onClick={copy}>{state === "copied" ? <><Check className="size-4" aria-hidden /> Copiada</> : <><Copy className="size-4" aria-hidden /> Copiar</>}</Button>
      {state === "failed" && <p className="mt-2 text-sm text-white/70" role="alert">O navegador não permitiu copiar. Selecione o texto e copie manualmente.</p>}
    </div>
  );
}
