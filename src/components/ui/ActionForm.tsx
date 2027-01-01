"use client";
import type { ReactNode } from "react";
import { FieldErrors, FormError, SubmitButton } from "./form";
import { Notice } from "./primitives";
import { UploadStatus } from "./UploadStatus";
import { useKeepAction } from "./useKeepAction";

const NO_ERRORS = {};
type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;

/** Formulário genérico ligado a uma server action com mensagens de erro/sucesso. */
export function ActionForm({ action, children, submitLabel, pendingText, variant = "primary", className = "", submitClassName = "" }: {
  action: (state: State, form: FormData) => Promise<State>;
  children?: ReactNode;
  submitLabel: string;
  pendingText?: string;
  variant?: "primary" | "secondary" | "accent" | "danger" | "ghost";
  className?: string;
  submitClassName?: string;
}) {
  const { state, pending, upload, props } = useKeepAction<State>(action, undefined, (s) => Boolean(s?.ok));
  return (
    <form {...props} className={`space-y-4 ${className}`}>
      <FieldErrors value={(!pending && state?.fieldErrors) || NO_ERRORS}>{children}</FieldErrors>
      <UploadStatus upload={upload} />
      {!pending && <FormError message={state?.error} />}
      {!pending && state?.ok && <Notice tone="success">{state.ok}</Notice>}
      <SubmitButton pending={pending} variant={variant} pendingText={pendingText} className={submitClassName}>{submitLabel}</SubmitButton>
    </form>
  );
}
