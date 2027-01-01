import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent";
const VARIANT: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:brightness-110 shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-brand-500)_40%,transparent),0_12px_30px_-16px_var(--color-brand-500)]",
  accent: "bg-accent-500 text-brand-950 hover:brightness-105 shadow-[0_12px_30px_-16px_var(--color-accent-500)]",
  secondary: "bg-panel text-ink ring-1 ring-inset ring-slate-200 hover:ring-slate-300 hover:bg-slate-50",
  ghost: "text-slate-700 hover:bg-slate-100",
  danger: "bg-panel text-status-overdue-ink ring-1 ring-inset ring-red-200 hover:bg-red-50",
};
const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] px-4 text-sm font-bold transition-[background-color,box-shadow,transform,filter] duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:active:scale-100";

export function buttonClass(variant: Variant = "primary", extra = "") {
  return `${BASE} ${VARIANT[variant]} ${extra}`;
}

export function Button({ variant = "primary", className = "", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={buttonClass(variant, className)} {...props} />;
}

export function LinkButton({ variant = "primary", className = "", ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={buttonClass(variant, className)} {...props} />;
}

export function Card({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={`card ${className}`} {...props} />;
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-8 flex animate-fade-up flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-sm font-medium text-brand-700">{eyebrow}</div>}
        <h1 className="text-[28px] leading-[1.1] font-extrabold tracking-[-0.025em] sm:text-[36px]">{title}</h1>
        {description && <p className="mt-3 max-w-2xl text-[15px] text-slate-500 sm:text-base">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex animate-fade-up flex-col items-center rounded-[20px] border border-dashed border-slate-300 bg-panel/60 px-6 py-14 text-center">
      {icon && <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-200">{icon}</div>}
      <h3 className="text-lg font-bold">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "success"; children: ReactNode }) {
  const tones = {
    info: "bg-brand-50 text-brand-900 ring-brand-200",
    warn: "bg-amber-50 text-amber-900 ring-amber-200",
    error: "bg-red-50 text-red-900 ring-red-200",
    success: "bg-green-50 text-green-900 ring-green-200",
  };
  return <div role={tone === "error" ? "alert" : "status"} className={`animate-fade-up rounded-[14px] px-4 py-3 text-sm ring-1 ring-inset ${tones[tone]}`}>{children}</div>;
}

export function Stat({ label, value, hint, icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: string }) {
  // Valor comprido (R$ 1.234.567,89) fica menor para caber em uma linha.
  const size = typeof value === "string" && value.length > 11 ? (value.length > 14 ? "text-[14px] sm:text-[20px]" : "text-[17px] sm:text-[22px]") : typeof value === "string" && value.length > 8 ? "text-[20px] sm:text-[28px]" : "text-[28px]";
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{label}</span>
        {icon && <span className={`grid size-9 place-items-center rounded-xl ${tone ?? "bg-slate-100 text-slate-600"}`}>{icon}</span>}
      </div>
      <div className={`num mt-3 ${size} leading-none font-semibold tracking-tight`}>{value}</div>
      {hint && <div className="mt-2 text-xs text-slate-500">{hint}</div>}
    </Card>
  );
}
