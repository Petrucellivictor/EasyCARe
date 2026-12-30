import { diffDays } from "@/lib/maintenance/dates";

export type WarrantyState = "active" | "expiring" | "expired";
export const WARRANTY_STATE_LABEL: Record<WarrantyState, string> = { active: "Vigente", expiring: "Vence em breve", expired: "Vencida" };
export const WARRANTY_STATE_CLS: Record<WarrantyState, string> = {
  active: "bg-status-ok/12 text-status-ok-ink ring-status-ok/30",
  expiring: "bg-status-soon/15 text-status-soon-ink ring-status-soon/40",
  expired: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** Vence pelo primeiro limite: data ou km. */
export function warrantyState(w: { warranty_until: string | null; km_limit: number | null }, today: string, currentKm?: number | null): WarrantyState {
  if (w.km_limit != null && currentKm != null && currentKm >= w.km_limit) return "expired";
  if (!w.warranty_until) return "active";
  const days = diffDays(today, w.warranty_until);
  return days < 0 ? "expired" : days <= 30 ? "expiring" : "active";
}

const STEPS = [30, 7, 0] as const;
/** Faixa do aviso (30, 7 ou 0 dias). Se o job falhar num dia, o seguinte ainda pega a faixa. */
export function warrantyTrigger(days: number): "d30" | "d7" | "d0" | null {
  if (days < 0) return null;
  const hit = STEPS.filter((s) => days <= s);
  return hit.length ? (`d${Math.min(...hit)}` as "d30" | "d7" | "d0") : null;
}

export function warrantyMessage(a: { part: string; vehicle: string; until: string; days: number; workshop: string | null }): { title: string; body: string } {
  const [y, m, d] = a.until.split("-");
  const when = a.days === 0 ? "vence hoje" : a.days === 1 ? "vence amanhã" : `vence em ${a.days} dias`;
  return {
    title: `Garantia ${when}: ${a.part}`,
    body: `A garantia de ${a.part} do ${a.vehicle}${a.workshop ? `, feita por ${a.workshop},` : ""} vale até ${d}/${m}/${y}. Se notou algum problema, fale com a oficina antes dessa data.`,
  };
}
