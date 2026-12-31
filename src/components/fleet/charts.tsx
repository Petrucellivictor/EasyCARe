"use client";
import { useId, useState } from "react";
import { formatBRL } from "@/lib/format";

export interface Series { key: string; label: string; color: string }
export interface Point { label: string; full: string; values: number[] }

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}
const compactBRL = (c: number) => (c === 0 ? "0" : `R$ ${(c / 100).toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 })}`);
const compactInt = (n: number) => n.toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

/** Colunas por mês, empilhadas quando há mais de uma série. Tem tabela equivalente. */
export function MonthColumns({ series, points, unit, caption, height = 220 }: { series: Series[]; points: Point[]; unit: "brl" | "int"; caption: string; height?: number }) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const fmt = unit === "brl" ? formatBRL : (n: number) => n.toLocaleString("pt-BR");
  const totals = points.map((p) => p.values.reduce((a, b) => a + b, 0));
  let max = niceMax(Math.max(...totals, 0));
  if (unit === "int") max = Math.max(4, Math.ceil(max / 4) * 4);
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((t) => t * max);
  const shown = active ?? points.length - 1;
  const p = points[shown];

  return (
    <figure>
      <figcaption className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {series.length > 1 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
            {series.map((s) => <li key={s.key} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden /> {s.label}</li>)}
          </ul>
        ) : <span className="sr-only">{caption}</span>}
        {p && (
          <div className="ml-auto text-right text-xs text-slate-500" aria-live="polite">
            <div>{p.full}{active === null ? " (mês atual)" : ""}</div>
            <div className="num text-lg font-semibold text-ink">{fmt(totals[shown])}</div>
            {series.length > 1 && <div className="num">{series.map((s, i) => `${s.label} ${fmt(p.values[i])}`).join(" · ")}</div>}
          </div>
        )}
      </figcaption>
      <div className="flex gap-2" onPointerLeave={() => setActive(null)}>
        <div className="num relative w-16 shrink-0 text-right text-[11px] text-slate-500" style={{ height }} aria-hidden>
          {ticks.map((t, i) => <span key={t} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${i * 25}%` }}>{unit === "brl" ? compactBRL(t) : compactInt(t)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height }}>
            {ticks.map((t, i) => <span key={t} className={`absolute inset-x-0 h-px ${i === 4 ? "bg-slate-300" : "bg-slate-200"}`} style={{ top: `${i * 25}%` }} aria-hidden />)}
            <div className="absolute inset-0 flex" role="group" aria-label={caption}>
              {points.map((pt, i) => (
                <button key={pt.full} type="button" onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)}
                  aria-label={`${pt.full}: ${fmt(totals[i])}`}
                  className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-t-md transition-colors ${active === i ? "bg-slate-100/80" : ""}`}>
                  {totals[i] > 0 && (
                    <span className="flex w-[62%] max-w-6 flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px]" style={{ height: `${Math.max((totals[i] / max) * 100, 1.2)}%`, transformOrigin: "bottom", animation: `bar-rise .7s ${i * 30}ms var(--ease-out-soft) both` }}>
                      {series.map((s, k) => pt.values[k] > 0 && <span key={s.key} className="block min-h-px w-full" style={{ background: s.color, flexGrow: pt.values[k], flexBasis: 0 }} />)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2 flex text-[11px] text-slate-500" aria-hidden>
            {points.map((pt, i) => <span key={pt.full} className={`flex-1 text-center ${i === shown ? "font-semibold text-ink" : ""} ${(points.length - 1 - i) % 2 ? "max-sm:invisible" : ""}`}>{pt.label}</span>)}
          </div>
        </div>
      </div>
      <details className="mt-4 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4" aria-controls={tableId}>Ver em tabela</summary>
        <div id={tableId} className="overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
          <table className="w-full text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-2 pr-3 font-medium">Mês</th>{series.map((s) => <th key={s.key} className="px-3 py-2 text-right font-medium">{s.label}</th>)}{series.length > 1 && <th className="py-2 pl-3 text-right font-medium">Total</th>}</tr></thead>
            <tbody className="divide-y divide-slate-200">
              {points.map((pt, i) => <tr key={pt.full}><td className="py-2 pr-3">{pt.full}</td>{pt.values.map((v, k) => <td key={k} className="num px-3 py-2 text-right whitespace-nowrap">{fmt(v)}</td>)}{series.length > 1 && <td className="num py-2 pl-3 text-right font-semibold whitespace-nowrap">{fmt(totals[i])}</td>}</tr>)}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
