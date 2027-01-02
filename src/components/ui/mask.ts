import type { FormEvent } from "react";

/** Aplica a máscara e mantém o cursor no fim só quando a pessoa digita no fim. */
export function mask(fn: (v: string) => string) {
  return (e: FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget, atEnd = el.selectionStart === el.value.length;
    const next = fn(el.value);
    if (next !== el.value && atEnd) el.value = next;
  };
}
