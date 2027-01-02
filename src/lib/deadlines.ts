/**
 * Prazos do veículo (licenciamento, IPVA, seguro, inspeção...).
 * Regras puras: estado pela data, gatilhos de aviso e chave antiduplicação.
 * A data é sempre a informada pelo dono; nada é estimado.
 */
import { diffDays, type IsoDate } from "@/lib/maintenance/dates";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import type { VehicleType } from "@/lib/types";
import { isWatercraft } from "@/lib/usage";

export const DEADLINE_KINDS = ["licensing", "ipva", "insurance", "inspection", "tachograph", "antt", "fire_extinguisher", "vessel_registration", "dpem", "other"] as const;
export type DeadlineKind = (typeof DEADLINE_KINDS)[number];

export const DEADLINE_KIND_LABEL: Record<DeadlineKind, string> = {
  licensing: "Licenciamento (CRLV)",
  ipva: "IPVA",
  insurance: "Seguro",
  inspection: "Inspeção veicular",
  tachograph: "Aferição do tacógrafo",
  antt: "Registro na ANTT",
  fire_extinguisher: "Extintor",
  vessel_registration: "Título da embarcação (TIE/TIEM)",
  dpem: "Seguro obrigatório da embarcação (DPEM)",
  other: "Outro prazo",
};

const ROAD_ONLY: readonly DeadlineKind[] = ["licensing", "inspection", "tachograph", "antt"];
const WATER_ONLY: readonly DeadlineKind[] = ["vessel_registration", "dpem"];
/** Prazos que fazem sentido no veículo: embarcação tem título e DPEM; os de trânsito ficam com os terrestres. */
export function deadlineKindsFor(type: VehicleType): DeadlineKind[] {
  const out = isWatercraft(type) ? ROAD_ONLY : WATER_ONLY;
  return DEADLINE_KINDS.filter((k) => !out.includes(k));
}

export function isDeadlineKind(v: unknown): v is DeadlineKind {
  return typeof v === "string" && (DEADLINE_KINDS as readonly string[]).includes(v);
}

export type DeadlineStatus = Extract<MaintenanceStatus, "scheduled" | "soon" | "urgent" | "overdue">;

/** Vencido: passou da data · Urgente: até 7 dias · Próximo: até 30 dias · Programado: depois disso. */
export function deadlineStatus(dueOn: IsoDate, today: IsoDate): { status: DeadlineStatus; days: number } {
  const days = diffDays(today, dueOn);
  const status: DeadlineStatus = days < 0 ? "overdue" : days <= 7 ? "urgent" : days <= 30 ? "soon" : "scheduled";
  return { status, days };
}

export const DEADLINE_DAYS_BEFORE = [30, 15, 7, 1, 0] as const;
export const DEADLINE_OVERDUE_REPEAT_DAYS = 7;

/** Gatilho atual do aviso (null fora das janelas). Vencido repete a cada 7 dias. */
export function deadlineTrigger(days: number): string | null {
  if (days < 0) return `overdue:${Math.floor(-days / DEADLINE_OVERDUE_REPEAT_DAYS)}`;
  const covering = DEADLINE_DAYS_BEFORE.filter((t) => days <= t);
  return covering.length ? `d${Math.min(...covering)}` : null;
}

/** A data entra na chave: corrigir a data do prazo reabre os avisos. */
export function deadlineDedupeKey(userId: string, deadlineId: string, dueOn: IsoDate, code: string): string {
  return `deadline:${userId}:${deadlineId}:${dueOn}:${code}`;
}

export function deadlineMessage(args: { title: string; vehicleLabel: string; dueOn: IsoDate; days: number }): { title: string; body: string } {
  const [y, m, d] = args.dueOn.split("-");
  const date = `${d}/${m}/${y}`;
  if (args.days < 0) {
    const n = -args.days;
    return { title: `${args.title} vencido`, body: `${args.title} do ${args.vehicleLabel} venceu em ${date} (há ${n} ${n === 1 ? "dia" : "dias"}). Regularize e marque como concluído no app.` };
  }
  if (args.days === 0) return { title: `${args.title} vence hoje`, body: `${args.title} do ${args.vehicleLabel} vence hoje (${date}).` };
  return {
    title: `${args.title} vence em ${args.days} ${args.days === 1 ? "dia" : "dias"}`,
    body: `${args.title} do ${args.vehicleLabel} vence em ${date}. Programe-se para não ter multa ou ficar sem cobertura.`,
  };
}
