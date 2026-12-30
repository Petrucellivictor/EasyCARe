"use client";
import { useFormStatus } from "react-dom";
import type { ComponentProps, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { buttonClass } from "./primitives";

const INPUT =
  "block w-full min-h-12 rounded-[13px] border-0 bg-slate-50 px-3.5 py-2.5 text-base text-ink ring-1 ring-inset ring-slate-200 transition-[box-shadow,background-color] duration-200 placeholder:text-slate-400 hover:ring-slate-300 focus:bg-panel focus:ring-2 focus:ring-brand-500 focus:outline-none disabled:opacity-60 sm:text-sm";

export function Field({ label, hint, error, children, htmlFor, required }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-slate-800">
        {label} {required && <span className="text-accent-600" aria-hidden>*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-status-overdue-ink">{error}</p>}
    </div>
  );
}

export function Input({ className = "", ...props }: ComponentProps<"input">) {
  return <input className={`${INPUT} ${className}`} {...props} />;
}
export function Textarea({ className = "", ...props }: ComponentProps<"textarea">) {
  return <textarea className={`${INPUT} min-h-24 ${className}`} {...props} />;
}
export function Select({ className = "", children, ...props }: ComponentProps<"select">) {
  return (
    <select className={`${INPUT} pr-9 ${className}`} {...props}>
      {children}
    </select>
  );
}

export function SubmitButton({ children, pendingText = "Salvando…", variant = "primary", className = "", pending: busy }: { children: ReactNode; pendingText?: string; pending?: boolean; variant?: "primary" | "secondary" | "accent" | "danger"; className?: string }) {
  const status = useFormStatus();
  const pending = busy ?? status.pending;
  return (
    <button type="submit" disabled={pending} className={buttonClass(variant, className)} aria-live="polite">
      {pending ? (<><Loader2 className="size-4 animate-spin" aria-hidden /> {pendingText}</>) : children}
    </button>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <p role="alert" className="animate-fade-up rounded-[14px] bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-inset ring-red-200">{message}</p>;
}
