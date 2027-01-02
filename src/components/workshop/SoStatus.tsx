import { Check } from "lucide-react";
import { SO_STATUS_LABEL } from "@/lib/labels";
import { formatDate } from "@/lib/format";
import type { ServiceOrderStatus } from "@/lib/types";
import { SO_DOT, STAGES, stageOf } from "./order-stage";

/** Status da OS por extenso, com o ponto de cor. */
export function SoStatus({ status, className = "" }: { status: ServiceOrderStatus; className?: string }) {
  return <span className={`inline-flex items-center gap-2 ${className}`}><span aria-hidden className={`size-2.5 shrink-0 rounded-full ${SO_DOT[status]}`} /><span>{SO_STATUS_LABEL[status]}</span></span>;
}

/**
 * Trilha da OS: trecho percorrido cheio, trecho por vir tracejado, como a faixa da pista.
 * `reached`: primeira vez em que a OS entrou em cada status, da mais antiga para a mais nova.
 */
export function SoTrail({ status, reached }: { status: ServiceOrderStatus; reached: { to_status: ServiceOrderStatus; created_at: string }[] }) {
  const canceled = status === "canceled";
  const at = canceled ? Math.max(0, ...reached.map((h) => stageOf(h.to_status))) : stageOf(status);
  const dates = STAGES.map((_, i) => reached.find((h) => stageOf(h.to_status) === i)?.created_at ?? null);
  return (
    <div className="mb-5">
      <ol aria-label="Etapas da ordem de serviço" className="grid grid-cols-[repeat(5,minmax(0,1fr))_auto]">
        {STAGES.map((name, i) => {
          const done = i < at || status === "delivered", here = i === at && !done;
          return (
            <li key={name} aria-current={here ? "step" : undefined} className="relative min-w-0">
              {i < STAGES.length - 1 && <span aria-hidden className={`absolute top-[11px] right-0 left-6 border-t-[3px] ${i < at ? "border-brand-500" : "border-dashed border-slate-300"}`} />}
              <span aria-hidden className={`relative grid size-6 place-items-center rounded-full ${done ? "bg-brand-600 text-white dark:bg-brand-500 dark:text-brand-950" : here ? canceled ? "bg-slate-400" : "bg-accent-500 ring-4 ring-accent-500/25" : "border-2 border-slate-300 bg-surface"}`}>{done && <Check className="size-3.5" strokeWidth={3} />}</span>
              <span className={`mt-1.5 block text-[15px] leading-tight max-sm:sr-only ${here ? "font-bold" : done ? "font-medium" : "text-slate-600"}`}>{name}<span className="sr-only">{done ? ", concluída" : here ? canceled ? ", cancelada aqui" : ", etapa atual" : ", por vir"}</span></span>
              {dates[i] && i <= at && <span className="num block text-[13px] text-slate-600 max-sm:hidden">{formatDate(dates[i])}</span>}
            </li>
          );
        })}
      </ol>
      <p aria-hidden className="mt-2 text-[15px] text-slate-600 sm:hidden">{canceled ? <>Cancelada na etapa <b className="font-semibold text-ink">{STAGES[at]}</b></> : <>Etapa <span className="num">{at + 1}</span> de <span className="num">{STAGES.length}</span>: <b className="font-semibold text-ink">{STAGES[at]}</b></>}</p>
    </div>
  );
}
