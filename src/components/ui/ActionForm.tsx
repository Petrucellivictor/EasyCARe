"use client";
import { useActionState, type ReactNode } from "react";
import { FormError, SubmitButton } from "./form";
import { Notice } from "./primitives";

type State = { error?: string; ok?: string } | undefined;

/** Formulário genérico ligado a uma server action com mensagens de erro/sucesso. */
export function ActionForm({ action, children, submitLabel, pendingText, variant = "primary", className = "", submitClassName = "" }: {
  action: (state: State, form: FormData) => Promise<State>;
  children?: ReactNode;
  submitLabel: string;
  pendingText?: string;
  variant?: "primary" | "secondary" | "accent" | "danger";
  className?: string;
  submitClassName?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={`space-y-4 ${className}`}>
      {children}
      <FormError message={state?.error} />
      {state?.ok && <Notice tone="success">{state.ok}</Notice>}
      <SubmitButton variant={variant} pendingText={pendingText} className={submitClassName}>{submitLabel}</SubmitButton>
    </form>
  );
}
