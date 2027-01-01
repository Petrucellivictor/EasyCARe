"use client";
import { useEffect, useEffectEvent, type RefObject } from "react";

const TABBABLE = "a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex]";

/**
 * Teclado em janela modal: o foco entra em `first` (ou no primeiro controle), Tab circula, Esc fecha e,
 * ao fechar, o foco volta a quem abriu. `opener` cobre o navegador que não foca o botão no clique.
 */
export function useDialogFocus(open: boolean, dialog: RefObject<HTMLElement | null>, { onClose, first, opener }: {
  onClose: () => void; first?: RefObject<HTMLElement | null>; opener?: RefObject<HTMLElement | null>;
}) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!open) return;
    const active = document.activeElement as HTMLElement | null;
    const back = active && active !== document.body ? active : opener?.current;
    const stops = () => [...(dialog.current?.querySelectorAll<HTMLElement>(TABBABLE) ?? [])].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
    (first?.current ?? stops()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab") return;
      const list = stops();
      if (!list.length) return; // janela escondida pelo tamanho da tela
      const at = list.indexOf(document.activeElement as HTMLElement);
      const edge = e.shiftKey ? at <= 0 : at === -1 || at === list.length - 1;
      if (!edge) return;
      e.preventDefault();
      (e.shiftKey ? list[list.length - 1] : list[0]).focus();
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); back?.focus(); };
  }, [open, dialog, first, opener]);
}
