"use client";
import { useEffect, useRef, useState } from "react";
import { ActionForm } from "@/components/ui/ActionForm";
import { Notice } from "@/components/ui/primitives";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
const DONE = "ec:pedido-confirmado";

/** Confirma o pedido na própria linha. A linha some em seguida, então o retorno aparece em `ConfirmedNotice`. */
export function ConfirmRequest({ id, who, action }: { id: string; who: string; action: (state: State, form: FormData) => Promise<State> }) {
  return (
    <ActionForm submitLabel="Confirmar horário" pendingText="Confirmando…" variant="secondary"
      action={async (state, form) => {
        const res = await action(state, form);
        if (!res?.error && !res?.fieldErrors) window.dispatchEvent(new CustomEvent(DONE, { detail: who }));
        return res;
      }}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="action" value="confirm" />
    </ActionForm>
  );
}

/** Fica fora da lista: diz que deu certo e recebe o foco que estava na linha que sumiu. */
export function ConfirmedNotice() {
  const [who, setWho] = useState<{ name: string }>();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = (e: Event) => setWho({ name: (e as CustomEvent<string>).detail });
    window.addEventListener(DONE, show);
    return () => window.removeEventListener(DONE, show);
  }, []);
  useEffect(() => { if (who) box.current?.focus(); }, [who]);
  return <div ref={box} tabIndex={-1} className={who ? "px-5 pb-4 outline-none sm:px-6" : "sr-only"}>{who && <Notice tone="success">Horário confirmado. {who.name} já aparece na agenda.</Notice>}</div>;
}
