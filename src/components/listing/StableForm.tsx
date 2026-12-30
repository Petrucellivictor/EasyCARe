"use client";
import { startTransition, useActionState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { FormError } from "@/components/ui/form";
import { Notice, buttonClass } from "@/components/ui/primitives";

type State = { error?: string; ok?: string } | undefined;
type Variant = "primary" | "secondary" | "accent" | "danger";

/**
 * Formulário de server action que mantém o que a pessoa digitou quando há erro
 * (o envio nativo do React 19 limpa os campos). `hideOnOk` troca o formulário pela mensagem de sucesso.
 */
export function StableForm({ action, children, submitLabel, pendingText = "Enviando…", variant = "primary", className = "", submitClassName = "", hideOnOk = false, submitName, submitValue, extraButtons }: {
  action: (state: State, form: FormData) => Promise<State>;
  children?: ReactNode; submitLabel: ReactNode; pendingText?: string; variant?: Variant; className?: string; submitClassName?: string; hideOnOk?: boolean; submitName?: string; submitValue?: string;
  /** Outros botões de envio; levam `name`/`value` no formulário. */
  extraButtons?: { name: string; value: string; label: string; variant: Variant }[];
}) {
  const [state, run, pending] = useActionState(action, undefined);
  if (hideOnOk && state?.ok) return <Notice tone="success">{state.ok}</Notice>;
  return (
    <form className={`space-y-4 ${className}`} onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
      startTransition(() => run(form));
    }}>
      {children}
      <FormError message={state?.error} />
      {state?.ok && !pending && <Notice tone="success">{state.ok}</Notice>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" name={submitName} value={submitValue} disabled={pending} className={buttonClass(variant, submitClassName)}>
          {pending ? <><Loader2 className="size-4 animate-spin" aria-hidden /> {pendingText}</> : submitLabel}
        </button>
        {extraButtons?.map((b) => <button key={b.value} type="submit" name={b.name} value={b.value} disabled={pending} className={buttonClass(b.variant)}>{b.label}</button>)}
      </div>
    </form>
  );
}
