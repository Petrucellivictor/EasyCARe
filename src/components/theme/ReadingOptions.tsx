"use client";
import { useSyncExternalStore } from "react";
import { READING_PREFS, type ReadingPref } from "@/lib/reading-prefs";

const listeners = new Set<() => void>();
const read = (k: ReadingPref): string => {
  const v = document.documentElement.dataset[k] ?? "normal";
  return (READING_PREFS[k] as readonly string[]).includes(v) ? v : "normal";
};
function write(k: ReadingPref, v: string) {
  const root = document.documentElement;
  if (v === "normal") delete root.dataset[k];
  else root.dataset[k] = v;
  try {
    if (v === "normal") localStorage.removeItem(`ec-${k}`);
    else localStorage.setItem(`ec-${k}`, v);
  } catch { /* armazenamento indisponível: vale só até fechar a página */ }
  listeners.forEach((l) => l());
}

const GROUPS: { key: ReadingPref; label: string; help: string; options: [string, string][] }[] = [
  { key: "text", label: "Tamanho do texto", help: "Aumenta também botões e campos.", options: [["normal", "Padrão"], ["large", "Grande"], ["larger", "Muito grande"]] },
  { key: "contrast", label: "Contraste", help: "O alto contraste escurece textos de apoio e bordas.", options: [["normal", "Padrão"], ["more", "Alto contraste"]] },
  { key: "motion", label: "Movimento", help: "Sem animações, mesmo que o aparelho não esteja configurado para isso.", options: [["normal", "Seguir o aparelho"], ["reduce", "Menos movimento"]] },
];

function Group({ g }: { g: (typeof GROUPS)[number] }) {
  const value = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => read(g.key), () => "normal");
  return (
    <fieldset className="min-w-0">
      <legend className="text-[15px] font-semibold text-slate-800">{g.label}</legend>
      <p className="mb-2 text-sm text-slate-600">{g.help}</p>
      <div className="flex flex-wrap gap-2">
        {g.options.map(([v, label]) => (
          <label key={v} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] px-3.5 text-[15px] ring-1 ring-slate-200 ring-inset has-[:checked]:bg-brand-50 has-[:checked]:font-semibold has-[:checked]:ring-2 has-[:checked]:ring-brand-500">
            <input type="radio" name={`leitura-${g.key}`} value={v} checked={value === v} onChange={() => write(g.key, v)} className="size-4" /> {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Texto maior, alto contraste e menos movimento. Vale neste aparelho, na hora, sem botão de salvar. */
export function ReadingOptions() {
  return <div className="space-y-5">{GROUPS.map((g) => <Group key={g.key} g={g} />)}</div>;
}
