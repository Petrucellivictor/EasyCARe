"use client";
import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { FormError } from "@/components/ui/form";
import { Notice, buttonClass } from "@/components/ui/primitives";

type State = { error?: string; ok?: string } | undefined;

/**
 * Como o ActionForm, mas sem apagar o que foi preenchido quando o servidor
 * devolve erro (o React limpa formulários com `action` ao terminar). Para
 * formulários longos e com fotos.
 */
export function KeepForm({ action, children, submitLabel, pendingText = "Salvando…", variant = "primary", className = "", submitClassName = "", resetOnOk = false, submitDisabled = false }: {
  action: (state: State, form: FormData) => Promise<State>; children?: ReactNode; submitLabel: string; pendingText?: string;
  variant?: "primary" | "secondary" | "accent" | "danger"; className?: string; submitClassName?: string; resetOnOk?: boolean; submitDisabled?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && resetOnOk) form.current?.reset(); }, [state, resetOnOk]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    startTransition(() => dispatch(data));
  };
  return (
    <form ref={form} onSubmit={submit} className={`space-y-4 ${className}`} aria-busy={pending}>
      {children}
      {!pending && <FormError message={state?.error} />}
      {!pending && state?.ok && <Notice tone="success">{state.ok}</Notice>}
      <button type="submit" disabled={pending || submitDisabled} className={buttonClass(variant, submitClassName)}>
        {pending ? <><Loader2 className="size-4 animate-spin" aria-hidden /> {pendingText}</> : submitLabel}
      </button>
    </form>
  );
}
