import { DEFAULT_THRESHOLDS, STATUS_SEVERITY, type MaintenanceStatus, type Thresholds } from "./engine";

export interface TravelItem {
  status: MaintenanceStatus;
  remaining_km: number | null;
  remaining_days: number | null;
  /** Intervalo por uso em vigor: define a faixa de "próxima" e "urgente". */
  interval: number | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Dias que passam enquanto o veículo anda `ahead`. Sem a média semanal não há como saber, e nada é estimado. */
export const travelDays = (ahead: number, weekly: number | null) => (weekly && weekly > 0 ? (ahead / weekly) * 7 : null);

/** Quanto sobra de cada limite depois de andar `ahead`. */
export function remainingAfter(i: TravelItem, ahead: number, weekly: number | null) {
  const days = travelDays(ahead, weekly);
  return { km: i.remaining_km == null ? null : i.remaining_km - ahead, days: i.remaining_days == null ? null : Math.round(i.remaining_days - (days ?? 0)) };
}

/**
 * Situação do item depois de andar mais `ahead`, com os mesmos limiares do motor de previsão.
 * O tempo só piora a situação: o resultado nunca é mais leve do que o de hoje.
 */
export function statusAfter(i: TravelItem, ahead: number, weekly: number | null, t: Thresholds = DEFAULT_THRESHOLDS): MaintenanceStatus {
  if (ahead <= 0 || i.status === "not_configured" || i.status === "needs_baseline") return i.status;
  const { km, days } = remainingAfter(i, ahead, weekly), base = i.interval ?? 0;
  const within = (d: number, k: number) => (days != null && days <= d) || (km != null && km <= k);
  const next: MaintenanceStatus = (days != null && days < 0) || (km != null && km < 0) ? "overdue"
    : within(t.urgentDays, clamp(base * t.urgentKmPct, t.urgentKmMin, t.urgentKmMax)) ? "urgent"
    : within(t.soonDays, clamp(base * t.soonKmPct, t.soonKmMin, t.soonKmMax)) ? "soon"
    : days != null && days <= t.scheduledDays ? "scheduled" : "ok";
  return STATUS_SEVERITY[next] > STATUS_SEVERITY[i.status] ? next : i.status;
}
