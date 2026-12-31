"use client";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const TOOLTIP = { borderRadius: 14, border: "1px solid var(--color-slate-200)", background: "var(--color-panel)", color: "var(--color-ink)" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brlCents = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function MonthlyBars({ data }: { data: { label: string; labor: number; parts: number }[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Gastos mensais com manutenção">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-slate-200)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="var(--color-slate-500)" />
          <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="var(--color-slate-500)" tickFormatter={(v: number) => brl(v)} width={80} />
          <Tooltip formatter={(v) => brl(Number(v))} cursor={{ fill: "var(--color-slate-100)" }} contentStyle={TOOLTIP} />
          <Bar dataKey="labor" name="Mão de obra" stackId="a" fill="var(--color-brand-600)" radius={[0, 0, 0, 0]} />
          <Bar dataKey="parts" name="Peças" stackId="a" fill="var(--color-accent-500)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const PALETTE = ["var(--color-brand-600)", "var(--color-accent-500)", "var(--color-status-ok)", "var(--color-status-soon)", "var(--color-brand-400)", "var(--color-slate-400)", "var(--color-status-overdue)", "var(--color-slate-600)"];

/**
 * Barras em HTML: nome e valor por extenso, sem depender do mouse, e o texto quebra em vez de cortar.
 * A linha "Outros" (`rest`) fica sem barra: a soma de muitos achataria a comparação entre os maiores.
 */
export function HorizontalBars({ data }: { data: { key: string; label: ReactNode; value: number; rest?: boolean }[] }) {
  const max = Math.max(...data.filter((d) => !d.rest).map((d) => d.value), 0);
  return (
    <ul className="space-y-3">
      {data.map((d, i) => (
        <li key={d.key} className={`text-sm ${d.rest ? "border-t border-slate-200 pt-3" : ""}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="min-w-0 wrap-anywhere text-slate-700">{d.label}</span><span className="num ml-auto font-medium">{brlCents(d.value)}</span></div>
          {!d.rest && <div aria-hidden className="mt-1 h-2.5 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${max > 0 ? Math.max((d.value / max) * 100, 1) : 0}%`, background: PALETTE[i % PALETTE.length] }} /></div>}
        </li>
      ))}
    </ul>
  );
}
