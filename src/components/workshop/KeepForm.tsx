"use client";
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { FieldErrors, FormError } from "@/components/ui/form";
import { UploadStatus } from "@/components/ui/UploadStatus";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { Notice, buttonClass } from "@/components/ui/primitives";

const NO_ERRORS = {};
type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;

/**
 * Como o ActionForm, com botão que pode ficar desligado e sem limpar os campos
 * depois de salvar (a não ser com `resetOnOk`). Para formulários longos e com fotos.
 */
export function KeepForm({ action, children, submitLabel, pendingText = "Salvando…", variant = "primary", className = "", submitClassName = "", resetOnOk = false, submitDisabled = false }: {
  action: (state: State, form: FormData) => Promise<State>; children?: ReactNode; submitLabel: string; pendingText?: string;
  variant?: "primary" | "secondary" | "accent" | "danger"; className?: string; submitClassName?: string; resetOnOk?: boolean; submitDisabled?: boolean;
}) {
  const { state, pending, upload, props } = useKeepAction<State>(action, undefined, (s) => resetOnOk && Boolean(s?.ok));
  return (
    <form {...props} className={`space-y-4 ${className}`}>
      <FieldErrors value={(!pending && state?.fieldErrors) || NO_ERRORS}>{children}</FieldErrors>
      <UploadStatus upload={upload} />
      {!pending && <FormError message={state?.error} />}
      {!pending && state?.ok && <Notice tone="success">{state.ok}</Notice>}
      <button type="submit" disabled={pending || submitDisabled} className={buttonClass(variant, submitClassName)}>
        {pending ? <><Loader2 className="size-4 animate-spin" aria-hidden /> {pendingText}</> : submitLabel}
      </button>
    </form>
  );
}
