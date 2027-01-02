"use client";
import { useSyncExternalStore } from "react";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { STATUS_SEVERITY } from "@/lib/maintenance/engine";
import { SYSTEM_LABEL } from "@/lib/labels";
import { PARTS, type Part } from "./models";
import type { PartColors, RGB } from "./renderer";

/** Cores de estado do CLAUDE.md em luz, para o desenho. Cinza (`null`): não configurada ou sem histórico. */
const COLOR: Record<MaintenanceStatus, { night: RGB; day: RGB } | null> = {
  ok: { night: [0.25, 0.6, 0.45], day: [0.2, 0.6, 0.42] },
  scheduled: { night: [0.34, 0.54, 0.98], day: [0.18, 0.42, 0.9] },
  soon: { night: [0.93, 0.74, 0.22], day: [0.92, 0.7, 0.05] },
  urgent: { night: [0.98, 0.5, 0.18], day: [0.96, 0.44, 0.08] },
  overdue: { night: [0.96, 0.3, 0.3], day: [0.86, 0.17, 0.17] },
  needs_baseline: null,
  not_configured: null,
};
/** Nome de cada peça na tela. */
export const PART_LABEL: Record<Part, string> = { ...SYSTEM_LABEL, high_voltage: "Bateria e recarga", hull: "Casco", propulsion: "Hélice ou turbina" };
const isPart = (s: string): s is Part => (PARTS as readonly string[]).includes(s);

export const partOf = (system: string): Part | null => (isPart(system) ? system : null);

/** Situação mais grave de cada sistema. O desenho mostra só ela; a lista mostra tudo. */
export function byPart<T extends { system: string; status: MaintenanceStatus }>(items: T[]): Map<Part, T> {
  const out = new Map<Part, T>();
  for (const i of items) {
    if (!isPart(i.system)) continue;
    const was = out.get(i.system);
    if (!was || STATUS_SEVERITY[i.status] > STATUS_SEVERITY[was.status]) out.set(i.system, i);
  }
  return out;
}
export function partColors(items: { system: string; status: MaintenanceStatus }[], light: boolean): PartColors {
  return Object.fromEntries([...byPart(items)].map(([p, i]) => [p, COLOR[i.status]?.[light ? "day" : "night"] ?? null]));
}

const subscribe = (cb: () => void) => {
  const m = new MutationObserver(cb), q = window.matchMedia("(prefers-color-scheme: light)");
  m.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  q.addEventListener("change", cb);
  return () => { m.disconnect(); q.removeEventListener("change", cb); };
};
/** O tema que está na tela agora, com a escolha salva ou a do sistema. */
export function useLight() {
  return useSyncExternalStore(subscribe, () => {
    const t = document.documentElement.dataset.theme;
    return t ? t === "light" : window.matchMedia("(prefers-color-scheme: light)").matches;
  }, () => false);
}
