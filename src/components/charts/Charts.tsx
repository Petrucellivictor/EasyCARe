"use client";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function MonthlyBars({ data }: { data: { label: string; labor: number; parts: number }[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Gastos mensais com manutenção">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" />
          <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" tickFormatter={(v: number) => brl(v)} width={80} />
          <Tooltip formatter={(v) => brl(Number(v))} cursor={{ fill: "#f1f5f9" }} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0" }} />
          <Bar dataKey="labor" name="Mão de obra" stackId="a" fill="#1d4ed8" radius={[0, 0, 0, 0]} />
          <Bar dataKey="parts" name="Peças" stackId="a" fill="#93b7fd" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const PALETTE = ["#1d4ed8", "#ea580c", "#16a34a", "#9333ea", "#0891b2", "#ca8a04", "#db2777", "#475569"];

export function HorizontalBars({ data }: { data: { label: string; value: number }[] }) {
  return (
    <div className="w-full" style={{ height: Math.max(120, data.length * 40) }} role="img" aria-label="Distribuição de gastos">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={150} tickLine={false} axisLine={false} fontSize={12} stroke="#334155" />
          <Tooltip formatter={(v) => brl(Number(v))} cursor={{ fill: "#f1f5f9" }} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0" }} />
          <Bar dataKey="value" name="Total" radius={[0, 6, 6, 0]}>
            {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
