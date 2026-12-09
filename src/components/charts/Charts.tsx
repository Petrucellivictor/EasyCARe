"use client";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const TOOLTIP = { borderRadius: 14, border: "1px solid var(--color-slate-200)", background: "var(--color-panel)", color: "var(--color-ink)" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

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

export function HorizontalBars({ data }: { data: { label: string; value: number }[] }) {
  return (
    <div className="w-full" style={{ height: Math.max(120, data.length * 40) }} role="img" aria-label="Distribuição de gastos">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={150} tickLine={false} axisLine={false} fontSize={12} stroke="var(--color-slate-700)" />
          <Tooltip formatter={(v) => brl(Number(v))} cursor={{ fill: "var(--color-slate-100)" }} contentStyle={TOOLTIP} />
          <Bar dataKey="value" name="Total" radius={[0, 6, 6, 0]}>
            {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
