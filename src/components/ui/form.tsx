"use client";
import { useFormStatus } from "react-dom";
import { createContext, useContext, useId, useImperativeHandle, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { loginHref, needOfMessage } from "@/lib/session-ended";
import { buttonClass } from "./primitives";

const INPUT =
  "block w-full min-h-12 rounded-[13px] border-0 bg-slate-50 px-3.5 py-2.5 text-base text-ink ring-1 ring-inset ring-slate-200 transition-[box-shadow,background-color] duration-200 placeholder:text-slate-500 hover:ring-slate-300 focus:bg-panel focus:ring-2 focus:ring-brand-500 focus:outline-none disabled:opacity-60 sm:text-sm";

/** Liga a dica e o erro do Field ao campo, para o leitor de tela anunciar os dois. */
const FieldContext = createContext<{ note?: string; invalid?: true }>({});
function useFieldAria() {
  const { note, invalid } = useContext(FieldContext);
  return { "aria-describedby": note, "aria-invalid": invalid };
}

/** Erros da action por `name` do campo. ActionForm, KeepForm e StableForm preenchem. */
export const FieldErrors = createContext<Record<string, string>>({});

/** O erro vem de `error` ou de FieldErrors, pelo `name` do campo (sem ele, pelo `htmlFor`). */
export function Field({ label, hint, error: ownError, children, htmlFor, name, required }: { label: string; hint?: ReactNode; error?: string; name?: string; children: ReactNode; htmlFor?: string; required?: boolean }) {
  const id = useId();
  const fromAction = useContext(FieldErrors)[name ?? htmlFor ?? ""];
  const error = ownError ?? fromAction;
  const note = hint || error ? id : undefined;
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-slate-800">
        {label} {required && <span className="text-accent-600" aria-hidden>*</span>}
      </label>
      <FieldContext value={{ note, invalid: error ? true : undefined }}>{children}</FieldContext>
      {hint && !error && <p id={note} className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p id={note} role="alert" className="mt-1 text-xs text-status-overdue-ink">{error}</p>}
    </div>
  );
}

export function Input({ className = "", ...props }: ComponentProps<"input">) {
  return <input {...useFieldAria()} className={`${INPUT} ${className}`} {...props} />;
}
export function Textarea({ className = "", ...props }: ComponentProps<"textarea">) {
  return <textarea {...useFieldAria()} className={`${INPUT} min-h-24 ${className}`} {...props} />;
}

/**
 * O React grava a opção padrão do <select> só na montagem: depois de salvar, o reinício do formulário voltava ao valor
 * antigo. Aqui o padrão acompanha `defaultValue` (ou `value`), como já acontece em input, textarea e checkbox.
 * A escolha que a pessoa fez e ainda não salvou não é trocada.
 */
export function Select({ className = "", children, ref: outer, ...props }: ComponentProps<"select">) {
  const ref = useRef<HTMLSelectElement>(null);
  const last = useRef<string>(undefined);
  useImperativeHandle(outer, () => ref.current!, []);
  const controlled = props.value !== undefined;
  const wanted = props.value ?? props.defaultValue;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.multiple || wanted == null) return;
    const next = String(wanted), before = last.current, shown = el.value;
    last.current = next;
    const options = [...el.options];
    if (!options.some((o) => o.value === next)) return;
    for (const o of options) if (o.defaultSelected !== (o.value === next)) o.defaultSelected = o.value === next;
    // Mudar o padrão pode mexer na seleção: repõe a da pessoa ou, se ela não tocou no campo, mostra o valor novo.
    const target = !controlled && before !== undefined && before !== next && shown === before ? next : shown;
    if (el.value !== target) el.value = target;
  });
  return (
    <select ref={ref} {...useFieldAria()} className={`${INPUT} pr-9 ${className}`} {...props}>
      {children}
    </select>
  );
}

/** Com `pending` (useKeepAction), o segundo envio já é barrado lá: o botão usa só `aria-disabled` e não perde o foco do teclado. */
export function SubmitButton({ children, pendingText = "Salvando…", variant = "primary", className = "", pending: busy }: { children: ReactNode; pendingText?: string; pending?: boolean; variant?: "primary" | "secondary" | "accent" | "danger" | "ghost"; className?: string }) {
  const status = useFormStatus();
  const pending = busy ?? status.pending;
  return (
    <button type="submit" disabled={busy === undefined && pending} aria-disabled={pending} className={buttonClass(variant, className)} aria-live="polite">
      {pending ? (<><Loader2 className="size-4 animate-spin" aria-hidden /> {pendingText}</>) : children}
    </button>
  );
}

/** Texto do erro. Se for sessão encerrada, com o link para entrar em outra aba e voltar a esta página. */
export function ErrorText({ message }: { message: string }) {
  const need = needOfMessage(message);
  if (!need || typeof window === "undefined") return message;
  return (
    <>
      {message}{" "}
      <a href={loginHref(need, window.location.pathname + window.location.search)} target="_blank" rel="noopener" className="flex min-h-11 w-fit items-center gap-1.5 font-semibold underline underline-offset-4">
        {need === "login" ? "Entrar em outra aba" : "Confirmar o código em outra aba"} <ExternalLink className="size-4 shrink-0" aria-hidden />
      </a>
    </>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <p role="alert" className="animate-fade-up rounded-[14px] bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-inset ring-red-200"><ErrorText message={message} /></p>;
}
