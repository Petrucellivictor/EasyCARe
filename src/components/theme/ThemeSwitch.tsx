"use client";
import { useSyncExternalStore } from "react";
import { prefersLessMotion } from "@/lib/reading-prefs";
import { Monitor, Moon, Sun } from "lucide-react";

type Theme = "system" | "light" | "dark";
const KEY = "ec-theme";
const listeners = new Set<() => void>();

function read(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}
function write(t: Theme) {
  try {
    if (t === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {
    /* armazenamento indisponível: vale só nesta página */
  }
  const apply = () => {
    if (t === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    listeners.forEach((l) => l());
  };
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (doc.startViewTransition && !prefersLessMotion()) doc.startViewTransition(apply);
  else apply();
}

const OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: "system", label: "Sistema", Icon: Monitor },
  { value: "light", label: "Claro", Icon: Sun },
  { value: "dark", label: "Escuro", Icon: Moon },
];

/** Seletor de tema com indicador deslizante. Pensado para o fundo escuro da barra lateral. */
export function ThemeSwitch() {
  const theme = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    read,
    () => "system" as Theme,
  );
  const idx = OPTIONS.findIndex((o) => o.value === theme);
  return (
    <div role="radiogroup" aria-label="Tema" className="relative grid grid-cols-3 rounded-xl bg-white/[0.06] p-1">
      <span aria-hidden className="absolute inset-y-1 w-[calc((100%-8px)/3)] rounded-[9px] bg-white/[0.13] transition-[left] duration-300 ease-out-soft"
        style={{ left: `calc(4px + ${idx} * (100% - 8px) / 3)` }} />
      {OPTIONS.map(({ value, label, Icon }) => (
        <button key={value} type="button" role="radio" aria-checked={theme === value} onClick={() => write(value)}
          className={`relative flex min-h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-medium transition-colors ${theme === value ? "text-white" : "text-white/60 hover:text-white"}`}>
          <Icon className="size-3.5" aria-hidden /> {label}
        </button>
      ))}
    </div>
  );
}
