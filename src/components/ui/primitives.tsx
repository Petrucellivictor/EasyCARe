import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent";
const VARIANT: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 dark:hover:bg-[#2c5190]",
  accent: "bg-accent-500 text-brand-950 hover:bg-[#43d3c6]",
  secondary: "bg-panel text-ink ring-1 ring-inset ring-slate-200 hover:ring-slate-300 hover:bg-slate-50",
  ghost: "text-slate-700 hover:bg-slate-100",
  danger: "bg-panel text-status-overdue-ink ring-1 ring-inset ring-red-200 hover:bg-red-50",
};
const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-[15px] font-semibold transition-[background-color,box-shadow,transform] duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:active:scale-100";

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
    <div className="mb-6 flex animate-fade-up flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[15px] font-medium text-slate-600">{eyebrow}</div>}
        <h1 className="text-[32px] leading-[1.05] font-bold sm:text-[40px]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-base text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex animate-fade-up flex-col items-start rounded-xl border border-slate-200 bg-panel px-6 py-8 sm:px-8 sm:py-10">
      {icon && <div className="mb-4 text-brand-700 [&_svg]:size-8">{icon}</div>}
      <h3 className="text-[22px] leading-tight font-bold">{title}</h3>
      {description && <p className="mt-1.5 max-w-lg text-[15px] text-slate-600">{description}</p>}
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
  return <div role={tone === "error" ? "alert" : "status"} className={`animate-fade-up rounded-[10px] px-4 py-3 text-[15px] ring-1 ring-inset ${tones[tone]}`}>{children}</div>;
}

export function Stat({ label, value, hint, icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: string }) {
  // Valor comprido (R$ 1.234.567,89) fica menor para caber em uma linha.
  const size = typeof value === "string" && value.length > 11 ? (value.length > 14 ? "text-[18px] sm:text-[24px]" : "text-[20px] sm:text-[28px]") : typeof value === "string" && value.length > 8 ? "text-[24px] sm:text-[34px]" : "text-[36px]";
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{label}</span>
        {icon && <span aria-hidden className={`grid size-9 place-items-center rounded-lg ${tone ?? "text-slate-500"}`}>{icon}</span>}
      </div>
      <div className={`num mt-2 ${size} leading-none font-bold`}>{value}</div>
      {hint && <div className="mt-2 text-[13px] text-slate-500">{hint}</div>}
    </Card>
  );
}
