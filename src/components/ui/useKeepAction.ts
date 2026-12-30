"use client";
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";

/**
 * useActionState sem apagar o que a pessoa digitou quando o servidor devolve erro
 * (o React limpa todo formulário com `action` ao terminar). Se `resetWhen` for
 * verdadeiro para o resultado, o formulário volta aos valores iniciais.
 * Espalhe `props` no <form> e passe `pending` ao SubmitButton.
 */
export function useKeepAction<S>(action: (state: Awaited<S>, form: FormData) => S | Promise<S>, initial: Awaited<S>, resetWhen?: (state: Awaited<S>) => boolean) {
  const [state, dispatch, pending] = useActionState<S, FormData>(action, initial);
  const ref = useRef<HTMLFormElement>(null);
  const shouldReset = resetWhen?.(state) ?? false;
  useEffect(() => { if (shouldReset) ref.current?.reset(); }, [state, shouldReset]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const button = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, button);
    startTransition(() => dispatch(data));
  };
  // `action` atende o envio feito antes de a página ficar interativa.
  return { state, pending, props: { ref, action: dispatch, onSubmit, "aria-busy": pending } };
}
