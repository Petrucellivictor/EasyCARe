/**
 * Motor de manutenção preventiva do EasyCARe.
 *
 * Regra central: a manutenção vence pelo PRIMEIRO limite atingido entre
 * quilometragem e tempo. A data por quilometragem é estimada a partir da
 * média semanal informada; a data por tempo vem do intervalo em meses.
 *
 * Funções puras (sem I/O) para serem testáveis e reutilizáveis no backend
 * (server actions, jobs agendados) e, futuramente, em apps móveis.
 */
import { brasiliaDay, addDays, addMonths, diffDays, minDate, parseIsoDate, toIsoDate, type IsoDate } from "./dates";

export type MaintenanceStatus =
  | "ok" // verde: em dia
  | "scheduled" // azul: programada
  | "soon" // amarelo: próxima
  | "urgent" // laranja: urgente
  | "overdue" // vermelho: vencida
  | "not_configured" // sem intervalo confiável
  | "needs_baseline"; // sem registro da última realização

export type RecommendationSource =
  | "manufacturer_manual"
  | "technical_bulletin"
  | "trusted_technical"
  | "complementary"
  | "user_defined";

export type ConfidenceLevel = "high" | "medium" | "low";

export interface IntervalRule {
  id?: string;
  scope: "vehicle" | "version" | "model";
  kmInterval: number | null;
  monthsInterval: number | null;
  severeKmInterval?: number | null;
  severeMonthsInterval?: number | null;
  sourceType: RecommendationSource;
  sourceReference?: string | null;
  confidence: ConfidenceLevel;
  updatedAt?: string;
}

export interface Baseline {
  date: IsoDate;
  km: number;
  recordId?: string | null;
}

export interface UsageProfile {
  /** Última quilometragem registrada (odômetro). */
  currentKm: number;
  /** Dia (YYYY-MM-DD) ou instante da última leitura de quilometragem; o instante vale pelo dia em Brasília. */
  currentKmUpdatedAt: string;
  /** Média de km por semana informada pelo proprietário. */
  weeklyKmAvg: number | null;
  /** Uso severo: aplica intervalos severos quando o fabricante os define. */
  severeUsage: boolean;
}

export interface Thresholds {
  urgentDays: number;
  soonDays: number;
  scheduledDays: number;
  urgentKmPct: number;
  urgentKmMin: number;
  urgentKmMax: number;
  soonKmPct: number;
  soonKmMin: number;
  soonKmMax: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  urgentDays: 7,
  soonDays: 30,
  scheduledDays: 60,
  urgentKmPct: 0.03,
  urgentKmMin: 100,
  urgentKmMax: 500,
  soonKmPct: 0.1,
  soonKmMin: 300,
  soonKmMax: 1500,
};

/** Embarcações: a agenda conta horas de motor. Os avisos saem na mesma proporção, na escala de horas. */
export const HOUR_THRESHOLDS: Thresholds = {
  ...DEFAULT_THRESHOLDS,
  urgentKmMin: 2,
  urgentKmMax: 5,
  soonKmMin: 5,
  soonKmMax: 20,
};

export interface ForecastInput {
  today: IsoDate | Date;
  interval: IntervalRule | null;
  baseline: Baseline | null;
  usage: UsageProfile;
  /** Há agendamento confirmado para esta manutenção. */
  hasAppointment?: boolean;
  thresholds?: Thresholds;
}

export interface Forecast {
  status: MaintenanceStatus;
  dueBy: "km" | "time" | null;
  effectiveKmInterval: number | null;
  effectiveMonthsInterval: number | null;
  usedSevereInterval: boolean;
  avgDailyKm: number | null;
  estimatedCurrentKm: number;
  /** true quando a km atual é projetada pela média (não lida no odômetro). */
  kmIsEstimated: boolean;
  dueKm: number | null;
  dueDateByTime: IsoDate | null;
  estimatedDateByKm: IsoDate | null;
  estimatedDueDate: IsoDate | null;
  remainingKm: number | null;
  remainingDays: number | null;
  cycleKey: string | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export function effectiveInterval(rule: IntervalRule, severe: boolean) {
  const useSevereKm = severe && rule.severeKmInterval != null;
  const useSevereMonths = severe && rule.severeMonthsInterval != null;
  return {
    km: useSevereKm ? rule.severeKmInterval! : rule.kmInterval,
    months: useSevereMonths ? rule.severeMonthsInterval! : rule.monthsInterval,
    usedSevere: useSevereKm || useSevereMonths,
  };
}

export function computeForecast(input: ForecastInput): Forecast {
  const t = input.thresholds ?? DEFAULT_THRESHOLDS;
  const today = toIsoDate(parseIsoDate(input.today));
  const readingDate = brasiliaDay(input.usage.currentKmUpdatedAt);
  const avgDailyKm =
    input.usage.weeklyKmAvg && input.usage.weeklyKmAvg > 0 ? input.usage.weeklyKmAvg / 7 : null;

  const daysSinceReading = Math.max(0, diffDays(readingDate, today));
  const projected = avgDailyKm ? Math.round(input.usage.currentKm + avgDailyKm * daysSinceReading) : input.usage.currentKm;
  const estimatedCurrentKm = Math.max(projected, input.usage.currentKm);
  const kmIsEstimated = estimatedCurrentKm !== input.usage.currentKm;

  const empty: Forecast = {
    status: "not_configured",
    dueBy: null,
    effectiveKmInterval: null,
    effectiveMonthsInterval: null,
    usedSevereInterval: false,
    avgDailyKm,
    estimatedCurrentKm,
    kmIsEstimated,
    dueKm: null,
    dueDateByTime: null,
    estimatedDateByKm: null,
    estimatedDueDate: null,
    remainingKm: null,
    remainingDays: null,
    cycleKey: null,
  };

  if (!input.interval) return empty;
  const eff = effectiveInterval(input.interval, input.usage.severeUsage);
  if (eff.km == null && eff.months == null) return empty;

  const withInterval = {
    ...empty,
    effectiveKmInterval: eff.km,
    effectiveMonthsInterval: eff.months,
    usedSevereInterval: eff.usedSevere,
  };
  if (!input.baseline) return { ...withInterval, status: "needs_baseline" };

  const { baseline } = input;
  const dueKm = eff.km != null ? baseline.km + eff.km : null;
  const dueDateByTime = eff.months != null ? addMonths(baseline.date, eff.months) : null;

  let remainingKm: number | null = null;
  let estimatedDateByKm: IsoDate | null = null;
  let kmReachedByReading = false;
  if (dueKm != null) {
    remainingKm = dueKm - estimatedCurrentKm;
    kmReachedByReading = input.usage.currentKm >= dueKm;
    if (avgDailyKm) {
      if (kmReachedByReading) {
        estimatedDateByKm = readingDate; // atingido até a última leitura
      } else {
        const daysFromReading = Math.ceil((dueKm - input.usage.currentKm) / avgDailyKm);
        estimatedDateByKm = addDays(readingDate, daysFromReading);
      }
    } else if (kmReachedByReading) {
      estimatedDateByKm = readingDate;
    }
  }

  const estimatedDueDate = minDate(estimatedDateByKm, dueDateByTime);
  let dueBy: "km" | "time" | null = null;
  if (kmReachedByReading) dueBy = "km";
  else if (estimatedDateByKm && dueDateByTime) dueBy = estimatedDateByKm < dueDateByTime ? "km" : "time";
  else if (dueDateByTime) dueBy = "time";
  else if (dueKm != null) dueBy = "km";

  const remainingDays = estimatedDueDate ? diffDays(today, estimatedDueDate) : null;

  // Status: o pior entre o critério de dias e o de km.
  const kmBase = eff.km ?? 0;
  const urgentKm = clamp(kmBase * t.urgentKmPct, t.urgentKmMin, t.urgentKmMax);
  const soonKm = clamp(kmBase * t.soonKmPct, t.soonKmMin, t.soonKmMax);

  let status: MaintenanceStatus;
  if ((remainingDays != null && remainingDays < 0) || (remainingKm != null && remainingKm < 0)) status = "overdue";
  else if ((remainingDays != null && remainingDays <= t.urgentDays) || (remainingKm != null && remainingKm <= urgentKm)) status = "urgent";
  else if ((remainingDays != null && remainingDays <= t.soonDays) || (remainingKm != null && remainingKm <= soonKm)) status = "soon";
  else if (input.hasAppointment || (remainingDays != null && remainingDays <= t.scheduledDays)) status = "scheduled";
  else status = "ok";

  const cycleKey = [baseline.recordId ?? "base", baseline.date, baseline.km, eff.km ?? "-", eff.months ?? "-"].join(":");

  return {
    ...withInterval,
    status,
    dueBy,
    dueKm,
    dueDateByTime,
    estimatedDateByKm,
    estimatedDueDate,
    remainingKm,
    remainingDays,
    cycleKey,
  };
}

// ---------------------------------------------------------------------------
// Resolução do intervalo aplicável e da linha de base
// ---------------------------------------------------------------------------
const SCOPE_RANK: Record<IntervalRule["scope"], number> = { vehicle: 3, version: 2, model: 1 };
const CONFIDENCE_RANK: Record<ConfidenceLevel, number> = { high: 3, medium: 2, low: 1 };

/** Prioriza o intervalo mais específico (veículo > versão > modelo), depois o mais confiável e o mais recente. */
export function resolveInterval(candidates: IntervalRule[]): IntervalRule | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort(
    (a, b) =>
      SCOPE_RANK[b.scope] - SCOPE_RANK[a.scope] ||
      CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence] ||
      (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
  )[0];
}

export interface RecordLike {
  id: string;
  performedAt: IsoDate;
  km: number;
  catalogIds: string[];
  voided: boolean;
}

/** Última realização válida (não anulada) de um item do catálogo. */
export function resolveBaseline(records: RecordLike[], catalogId: string): Baseline | null {
  const relevant = records
    .filter((r) => !r.voided && r.catalogIds.includes(catalogId))
    .sort((a, b) => b.performedAt.localeCompare(a.performedAt) || b.km - a.km);
  const last = relevant[0];
  return last ? { date: last.performedAt, km: last.km, recordId: last.id } : null;
}

// ---------------------------------------------------------------------------
// Indicador de saúde preventiva (não é laudo mecânico)
// ---------------------------------------------------------------------------
export interface HealthIndex {
  score: number | null;
  configured: number;
  counts: Record<MaintenanceStatus, number>;
}

export function computeHealthIndex(statuses: MaintenanceStatus[]): HealthIndex {
  const counts: Record<MaintenanceStatus, number> = {
    ok: 0, scheduled: 0, soon: 0, urgent: 0, overdue: 0, not_configured: 0, needs_baseline: 0,
  };
  for (const s of statuses) counts[s]++;
  const configured = counts.ok + counts.scheduled + counts.soon + counts.urgent + counts.overdue;
  if (configured === 0) return { score: null, configured, counts };
  const penalty = counts.overdue * 25 + counts.urgent * 10 + counts.soon * 3 + counts.needs_baseline * 2;
  return { score: clamp(Math.round(100 - penalty), 0, 100), configured, counts };
}

export const STATUS_SEVERITY: Record<MaintenanceStatus, number> = {
  overdue: 6, urgent: 5, soon: 4, scheduled: 3, needs_baseline: 2, ok: 1, not_configured: 0,
};

export function worstStatus(statuses: MaintenanceStatus[]): MaintenanceStatus {
  return statuses.reduce<MaintenanceStatus>(
    (worst, s) => (STATUS_SEVERITY[s] > STATUS_SEVERITY[worst] ? s : worst),
    "not_configured",
  );
}
