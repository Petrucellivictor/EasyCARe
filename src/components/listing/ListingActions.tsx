"use client";
import { useState, useTransition } from "react";
import { BadgeDollarSign, Loader2, Pause, Play, Trash2 } from "lucide-react";
import { FormError } from "@/components/ui/form";
import { Notice, buttonClass } from "@/components/ui/primitives";
import { setListingStatus } from "@/app/app/classificados/actions";
import { orSessionError } from "@/lib/session-ended";
import type { ListingStatus } from "@/lib/listings";

type Target = "published" | "paused" | "sold" | "removed";
const CONFIRM: Partial<Record<Target, { text: string; yes: string }>> = {
  sold: { text: "O anúncio sai do ar e é encerrado. Não dá para desfazer.", yes: "Sim, foi vendido" },
  removed: { text: "O anúncio é encerrado de vez. Para anunciar de novo, será preciso outra análise.", yes: "Remover anúncio" },
};

export function ListingActions({ id, status }: { id: string; status: ListingStatus }) {
  const [ask, setAsk] = useState<Target | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | undefined>();
  const [pending, start] = useTransition();
  const run = (to: Target) => start(async () => { setMsg(await orSessionError(setListingStatus(id, to))); setAsk(null); });
  const confirm = ask && CONFIRM[ask];
  return (
    <div className="space-y-3">
      {confirm ? (
        <div className="space-y-3 rounded-[10px] bg-slate-50 p-4 text-sm" role="alertdialog" aria-label="Confirmar">
          <p>{confirm.text}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => run(ask)} className={buttonClass(ask === "sold" ? "accent" : "danger")}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden />}{confirm.yes}</button>
            <button type="button" onClick={() => setAsk(null)} className={buttonClass("ghost")}>Voltar</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          {status === "published" && <button type="button" disabled={pending} onClick={() => run("paused")} className={buttonClass("secondary")}><Pause className="size-4" aria-hidden /> Pausar anúncio</button>}
          {status === "paused" && <button type="button" disabled={pending} onClick={() => run("published")} className={buttonClass("accent")}><Play className="size-4" aria-hidden /> Publicar de novo</button>}
          {(status === "published" || status === "paused") && <button type="button" onClick={() => setAsk("sold")} className={buttonClass("secondary")}><BadgeDollarSign className="size-4" aria-hidden /> Marcar como vendido</button>}
          <button type="button" onClick={() => setAsk("removed")} className={buttonClass("ghost", "text-status-overdue-ink")}><Trash2 className="size-4" aria-hidden /> Remover anúncio</button>
        </div>
      )}
      <FormError message={msg?.error} />
      {msg?.ok && <Notice tone="success">{msg.ok}</Notice>}
    </div>
  );
}
