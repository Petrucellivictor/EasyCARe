"use client";
import { useSyncExternalStore } from "react";
import { MAX_COMPARE, parseCompareIds } from "@/lib/listings";

/** Anúncios marcados para comparar, guardados neste navegador (até 3). */
const KEY = "ec-compare";
const listeners = new Set<() => void>();
let memory = "";

function read(): string {
  try { return parseCompareIds(localStorage.getItem(KEY) ?? "").join(","); } catch { return memory; }
}
function write(ids: string[]) {
  memory = ids.join(",");
  try { localStorage.setItem(KEY, memory); } catch { /* sem armazenamento: vale só nesta página */ }
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => { listeners.delete(l); window.removeEventListener("storage", l); };
}

export function useCompare() {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  const ids = raw ? raw.split(",") : [];
  return {
    ids,
    full: ids.length >= MAX_COMPARE,
    toggle: (id: string) => write(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id].slice(0, MAX_COMPARE)),
    clear: () => write([]),
  };
}
