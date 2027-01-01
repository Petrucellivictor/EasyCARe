"use client";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, buttonClass } from "./primitives";
import { FormError } from "./form";
import { useKeepAction } from "./useKeepAction";

type State = { error?: string; ok?: string } | undefined;
const NIGHT = "inline-flex min-h-11 items-center rounded-[14px] px-4 text-sm font-semibold text-white/75 ring-1 ring-white/15 transition hover:bg-white/10 hover:text-white";

/**
 * Ação em dois toques, para o que não dá para desfazer. O primeiro toque só mostra a pergunta, com o foco em
 * "Voltar" e o botão de confirmar parado por meio segundo: toque duplo ou Enter repetido não confirma.
 * Parado ou enviando, o botão usa `aria-disabled` e o envio é barrado aqui: com `disabled`, o clique tiraria o foco do teclado. `night`: sobre fundo escuro nos dois temas.
 */
export function ConfirmForm({ action, fields = {}, label, ariaLabel, question, confirm, variant = "ghost", className = "", openerClassName, night = false, disabled = false }: {
  action: (s: State, f: FormData) => Promise<State>; fields?: Record<string, string>; label: ReactNode; ariaLabel?: string; question: string; confirm: string;
  variant?: "ghost" | "secondary" | "danger"; className?: string; openerClassName?: string; night?: boolean; disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [armed, setArmed] = useState(false);
  const { state, pending, props } = useKeepAction<State>(action, undefined);
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const [old, setOld] = useState<State>(undefined); // erro da tentativa anterior: não reaparece ao abrir de novo
  useEffect(() => {
    if (asking) {
      back.current?.focus();
      const timer = setTimeout(() => setArmed(true), 500);
      return () => { clearTimeout(timer); setArmed(false); };
    }
    if (returning.current) { returning.current = false; opener.current?.focus(); }
  }, [asking]);
  const cancel = () => { returning.current = true; setOld(state); setAsking(false); };

  const waiting = pending || !armed;
  const submit = (e: FormEvent<HTMLFormElement>) => { if (waiting) e.preventDefault(); else props.onSubmit(e); };

  if (!asking) {
    return <button ref={opener} type="button" disabled={disabled} aria-label={ariaLabel} onClick={() => setAsking(true)} className={openerClassName ?? (night ? NIGHT : buttonClass(variant, className))}>{label}</button>;
  }
  return (
    <form {...props} onSubmit={submit} role="group" aria-labelledby={id} onKeyDown={(e) => { if (e.key === "Escape" && !pending) cancel(); }} className={`animate-fade-up space-y-2 ${className}`}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <p id={id} className={`max-w-72 text-sm ${night ? "text-white/80" : "text-slate-600"}`}>{question}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" aria-disabled={waiting} className={buttonClass("danger")} aria-live="polite">{pending ? "Aguarde…" : confirm}</button>
        {night ? <button ref={back} type="button" disabled={pending} onClick={cancel} className={NIGHT}>Voltar</button>
          : <Button ref={back} type="button" variant="ghost" disabled={pending} onClick={cancel}>Voltar</Button>}
      </div>
      {!pending && state !== old && <FormError message={state?.error} />}
    </form>
  );
}
