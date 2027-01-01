"use client";
import { startTransition, useActionState, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { sessionMessage } from "@/lib/session-ended";
import { focusError, reveal, stayedPut } from "./form-focus";
import { needsDirectUpload, sendLargeFiles, type UploadItem } from "@/lib/uploads-client";

/** Situação do envio direto dos arquivos. Desenhe com <UploadStatus upload={upload} />. */
export interface UploadState { busy: boolean; items: UploadItem[]; error?: string; cancel: () => void; retry: () => void }
const IDLE = { busy: false, items: [] as UploadItem[], error: undefined as string | undefined };

/**
 * useActionState sem apagar o que a pessoa digitou quando o servidor devolve erro
 * (o React limpa todo formulário com `action` ao terminar). Se `resetWhen` for
 * verdadeiro para o resultado, o formulário volta aos valores iniciais.
 * Sessão encerrada no envio também vira `error` no estado, com os campos mantidos.
 * Arquivos que somam 4 MB ou mais vão antes, direto ao Storage (DT-022): a action chama receiveUploads().
 * Com erro, o foco vai ao primeiro campo recusado (ou à mensagem), se a pessoa não tiver ido para outro lugar durante o envio.
 * Espalhe `props` no <form>, passe `pending` ao SubmitButton e mostre `upload` nos formulários com arquivo.
 */
export function useKeepAction<S>(action: (state: Awaited<S>, form: FormData) => S | Promise<S>, initial: Awaited<S>, resetWhen?: (state: Awaited<S>) => boolean) {
  // `native` atende o envio feito antes de a página ficar interativa; `dispatch`, todos os outros.
  const [first, native] = useActionState<S, FormData>(action, initial);
  const [state, dispatch, running] = useActionState<S, FormData>(async (prev, form) => {
    try { return await action(prev, form); } catch (e) {
      const error = sessionMessage(e);
      if (!error) throw e;
      return { ...prev, error, ok: undefined, fieldErrors: undefined } as Awaited<S>;
    }
  }, first);
  const [sending, setSending] = useState(IDLE);
  const abort = useRef<AbortController>(null);
  const button = useRef<HTMLElement>(null);
  const ref = useRef<HTMLFormElement>(null);
  const failed = typeof state === "object" && state !== null && "error" in state && Boolean(state.error);
  const shouldReset = !failed && (resetWhen?.(state) ?? false);
  // Antes de a tela aparecer: depois, apagaria o que a pessoa já começou a digitar.
  useLayoutEffect(() => { if (shouldReset) ref.current?.reset(); }, [state, shouldReset]);
  useEffect(() => () => abort.current?.abort(), []);
  const pending = running || sending.busy;

  const before = useRef<Element>(null);
  const seen = useRef<unknown>(initial);
  const failure = sending.error ? sending : failed ? state : null;
  useEffect(() => {
    if (pending || seen.current === failure) return;
    seen.current = failure;
    if (!failure || !ref.current || !stayedPut(before.current)) return;
    const errors = "fieldErrors" in failure && typeof failure.fieldErrors === "object" ? failure.fieldErrors : null;
    focusError(ref.current, Object.keys(errors ?? {}));
  }, [failure, pending]);
  // Validação do navegador: ele foca o primeiro campo, mas pode deixá-lo sob o cabeçalho fixo.
  const checking = useRef(false);
  const onInvalidCapture = (e: FormEvent<HTMLFormElement>) => {
    if (checking.current) return;
    checking.current = true;
    setTimeout(() => { checking.current = false; });
    reveal(e.target as HTMLElement);
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || abort.current) return;
    button.current = (e.nativeEvent as SubmitEvent).submitter;
    before.current = document.activeElement;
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
  return { state, pending, upload, props: { ref, action: native, onSubmit, onInvalidCapture, "aria-busy": pending } };
}
