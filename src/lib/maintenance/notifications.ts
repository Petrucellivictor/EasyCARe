/**
 * Regras de disparo de notificações preventivas.
 * - Por tempo: 30, 20, 15, 7, 1 e 0 dias antes (configurável por usuário).
 * - Por quilometragem: 1000, 500 e 200 km antes (configurável).
 * - Após o vencimento: repete a cada N dias.
 * Cada gatilho gera uma chave única (usuário + agenda + ciclo + gatilho),
 * garantida por índice único no banco: não há envio duplicado no mesmo ciclo.
 */
import type { Forecast } from "./engine";
import type { UsageUnit } from "@/lib/usage";

export interface NotificationPrefs {
  daysBefore: number[];
  kmBefore: number[];
  overdueRepeatDays: number;
}

export const DEFAULT_PREFS: NotificationPrefs = {
  daysBefore: [30, 20, 15, 7, 1, 0],
  kmBefore: [1000, 500, 200],
  overdueRepeatDays: 7,
};

/** Aviso por horas de motor em jet ski e lancha. A preferência da pessoa é em km e não serve a horímetro. */
export const HOURS_BEFORE = [10, 5, 2];
export const prefsFor = (prefs: NotificationPrefs, unit: UsageUnit): NotificationPrefs => (unit === "h" ? { ...prefs, kmBefore: HOURS_BEFORE } : prefs);

export interface NotificationTrigger {
  code: string; // ex.: d15, km500, overdue:0
  kind: "maintenance_due" | "maintenance_overdue";
  basis: "time" | "km";
}

/** Menor limite que ainda cobre o valor restante (ex.: faltam 10 dias → faixa 15). */
function currentTier(remaining: number, tiers: number[]): number | null {
  const covering = tiers.filter((t) => remaining <= t);
  return covering.length ? Math.min(...covering) : null;
}

export function notificationTrigger(f: Forecast, prefs: NotificationPrefs = DEFAULT_PREFS): NotificationTrigger | null {
  if (!f.cycleKey) return null;
  if (f.status === "overdue") {
    const daysOver = f.remainingDays != null && f.remainingDays < 0 ? -f.remainingDays : 0;
    const bucket = Math.floor(daysOver / Math.max(1, prefs.overdueRepeatDays));
    return { code: `overdue:${bucket}`, kind: "maintenance_overdue", basis: f.dueBy ?? "time" };
  }
  const dayTier = f.remainingDays != null ? currentTier(f.remainingDays, prefs.daysBefore) : null;
  const kmTier = f.remainingKm != null ? currentTier(f.remainingKm, prefs.kmBefore) : null;
  if (dayTier == null && kmTier == null) return null;
  // Escolhe o gatilho proporcionalmente mais próximo do vencimento.
  if (dayTier != null && kmTier != null) {
    const dayRatio = dayTier / Math.max(...prefs.daysBefore, 1);
    const kmRatio = kmTier / Math.max(...prefs.kmBefore, 1);
    return kmRatio < dayRatio
      ? { code: `km${kmTier}`, kind: "maintenance_due", basis: "km" }
      : { code: `d${dayTier}`, kind: "maintenance_due", basis: "time" };
  }
  if (dayTier != null) return { code: `d${dayTier}`, kind: "maintenance_due", basis: "time" };
  return { code: `km${kmTier}`, kind: "maintenance_due", basis: "km" };
}

export function dedupeKey(userId: string, scheduleId: string, cycleKey: string, code: string): string {
  return `maint:${userId}:${scheduleId}:${cycleKey}:${code}`;
}

const BENEFITS = [
  "A manutenção preventiva evita falhas inesperadas.",
  "Cuidar em dia aumenta a vida útil dos componentes.",
  "Prevenir custa menos do que reparos corretivos.",
  "Manutenção em dia aumenta a sua segurança.",
  "Histórico em dia preserva o valor de revenda.",
  "Veículo revisado é veículo mais confiável.",
];

const fmtUsage = (n: number, unit: UsageUnit) => `${new Intl.NumberFormat("pt-BR").format(Math.max(0, Math.round(n)))} ${unit === "h" ? "h de motor" : "km"}`;
const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

export function buildMaintenanceMessage(args: {
  serviceName: string;
  vehicleLabel: string;
  forecast: Forecast;
  trigger: NotificationTrigger;
  unit?: UsageUnit;
}): { title: string; body: string } {
  const { serviceName, vehicleLabel, forecast: f, trigger, unit = "km" } = args;
  const benefit = BENEFITS[Math.abs(hash(trigger.code + serviceName)) % BENEFITS.length];
  const parts: string[] = [];
  if (trigger.kind === "maintenance_overdue") {
    const title = `Manutenção preventiva vencida: ${serviceName}`;
    if (f.dueBy === "km" && f.remainingKm != null && f.remainingKm < 0)
      parts.push(`${vehicleLabel} passou cerca de ${fmtUsage(-f.remainingKm, unit)} do intervalo recomendado para ${serviceName.toLowerCase()}.`);
    else if (f.estimatedDueDate)
      parts.push(`O prazo recomendado para ${serviceName.toLowerCase()} do ${vehicleLabel} venceu em ${fmtDate(f.estimatedDueDate)}.`);
    parts.push("Agende assim que possível.", benefit);
    return { title, body: parts.join(" ") };
  }
  const title = `Manutenção preventiva próxima: ${serviceName}`;
  if (trigger.basis === "km" && f.remainingKm != null) {
    parts.push(`Seu ${vehicleLabel} está próximo da próxima ${serviceName.toLowerCase()}. Faltam aproximadamente ${fmtUsage(f.remainingKm, unit)} para atingir o intervalo recomendado.`);
  } else if (f.remainingDays === 0) {
    parts.push(`Hoje é a data prevista para ${serviceName.toLowerCase()} do seu ${vehicleLabel}.`);
  } else if (f.remainingDays != null && f.estimatedDueDate) {
    const dias = f.remainingDays === 1 ? "1 dia" : `${f.remainingDays} dias`;
    parts.push(`Faltam ${dias} para ${serviceName.toLowerCase()} do seu ${vehicleLabel} (previsão: ${fmtDate(f.estimatedDueDate)}, por ${f.dueBy === "km" ? (unit === "h" ? "horas de motor estimadas" : "quilometragem estimada") : "tempo"}).`);
  }
  parts.push(benefit);
  return { title, body: parts.join(" ") };
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
