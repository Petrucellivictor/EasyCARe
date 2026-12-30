"use client";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { needsDirectUpload, sendLargeFiles, type UploadItem } from "@/lib/uploads-client";

/** Situação do envio direto dos arquivos. Desenhe com <UploadStatus upload={upload} />. */
export interface UploadState { busy: boolean; items: UploadItem[]; error?: string; cancel: () => void; retry: () => void }
const IDLE = { busy: false, items: [] as UploadItem[], error: undefined as string | undefined };

/**
 * useActionState sem apagar o que a pessoa digitou quando o servidor devolve erro
 * (o React limpa todo formulário com `action` ao terminar). Se `resetWhen` for
 * verdadeiro para o resultado, o formulário volta aos valores iniciais.
 * Arquivos que somam 4 MB ou mais vão antes, direto ao Storage (DT-022): a action chama receiveUploads().
 * Espalhe `props` no <form>, passe `pending` ao SubmitButton e mostre `upload` nos formulários com arquivo.
 */
export function useKeepAction<S>(action: (state: Awaited<S>, form: FormData) => S | Promise<S>, initial: Awaited<S>, resetWhen?: (state: Awaited<S>) => boolean) {
  const [state, dispatch, running] = useActionState<S, FormData>(action, initial);
  const [sending, setSending] = useState(IDLE);
  const abort = useRef<AbortController>(null);
  const button = useRef<HTMLElement>(null);
  const ref = useRef<HTMLFormElement>(null);
  const shouldReset = resetWhen?.(state) ?? false;
  useEffect(() => { if (shouldReset) ref.current?.reset(); }, [state, shouldReset]);
  useEffect(() => () => abort.current?.abort(), []);
  const pending = running || sending.busy;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || abort.current) return;
    button.current = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, button.current);
    if (!needsDirectUpload(data)) {
      setSending(IDLE);
      startTransition(() => dispatch(data));
      return;
    }
    const control = new AbortController();
    abort.current = control;
    setSending({ ...IDLE, busy: true });
    void sendLargeFiles(data, (items) => setSending({ ...IDLE, busy: true, items }), control.signal).then(({ form, items, error }) => {
      abort.current = null;
      startTransition(() => {
        setSending(form ? IDLE : { busy: false, items, error: error ?? "Não foi possível enviar os arquivos. Tente de novo." });
        if (form) dispatch(form);
      });
    });
  };
  const upload: UploadState = { ...sending, cancel: () => abort.current?.abort(), retry: () => ref.current?.requestSubmit(button.current) };
  // `action` atende o envio feito antes de a página ficar interativa.
  return { state, pending, upload, props: { ref, action: dispatch, onSubmit, "aria-busy": pending } };
}
