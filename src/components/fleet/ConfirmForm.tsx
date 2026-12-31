"use client";
import { useState } from "react";
import { Button } from "@/components/ui/primitives";
import { FormError, SubmitButton } from "@/components/ui/form";
import { useKeepAction } from "@/components/ui/useKeepAction";

type State = { error?: string; ok?: string } | undefined;

/** Ação em dois toques, para o que não dá para desfazer. */
export function ConfirmForm({ action, fields, label, question, confirm, variant = "ghost" }: {
  action: (s: State, f: FormData) => Promise<State>; fields: Record<string, string>; label: string; question: string; confirm: string; variant?: "ghost" | "secondary";
}) {
  const [asking, setAsking] = useState(false);
  const { state, pending, props } = useKeepAction<State>(action, undefined);
  if (!asking) return <Button type="button" variant={variant} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <form {...props} className="animate-fade-up space-y-2">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <p className="max-w-72 text-sm text-slate-600">{question}</p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={pending} variant="danger" pendingText="Aguarde…">{confirm}</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setAsking(false)}>Voltar</Button>
      </div>
      <FormError message={state?.error} />
    </form>
  );
}
