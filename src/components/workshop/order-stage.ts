import type { ServiceOrderStatus } from "@/lib/types";
import { formatDate, isoDay, todayIso } from "@/lib/format";

/** Etapas da OS como o cliente e a oficina as contam. Vários status cabem em uma etapa. */
export const STAGES = ["Entrada", "Diagnóstico", "Orçamento", "Serviço", "Retirada", "Entrega"] as const;
const STAGE_OF: Record<ServiceOrderStatus, number> = {
  scheduled: 0, awaiting_dropoff: 0, received: 0, diagnosing: 1, awaiting_approval: 2, awaiting_parts: 3, in_service: 3, testing: 3,
  completed: 4, ready_for_pickup: 4, delivered: 5, canceled: -1,
};
export const stageOf = (s: ServiceOrderStatus) => STAGE_OF[s];

/** Colunas do pátio, na ordem em que o veículo passa por elas. */
export const YARD: { title: string; statuses: ServiceOrderStatus[]; empty: string }[] = [
  { title: "Entrada e diagnóstico", statuses: ["scheduled", "awaiting_dropoff", "received", "diagnosing"], empty: "Ninguém na entrada." },
  { title: "Esperando o cliente", statuses: ["awaiting_approval"], empty: "Nenhum orçamento sem resposta." },
  { title: "Em serviço", statuses: ["awaiting_parts", "in_service", "testing"], empty: "Nenhum serviço em execução." },
  { title: "Prontos", statuses: ["completed", "ready_for_pickup"], empty: "Nada para retirar." },
];
export const OPEN_STATUSES = YARD.flatMap((c) => c.statuses);

/** Ponto de cor do status. A cor só diz o estado: amarelo espera alguém, azul está andando, verde está pronto. */
export const SO_DOT: Record<ServiceOrderStatus, string> = {
  scheduled: "bg-slate-400", awaiting_dropoff: "bg-slate-400", received: "bg-status-scheduled", diagnosing: "bg-status-scheduled",
  awaiting_approval: "bg-status-soon", awaiting_parts: "bg-status-soon", in_service: "bg-status-scheduled", testing: "bg-status-scheduled",
  completed: "bg-status-ok", ready_for_pickup: "bg-status-ok", delivered: "bg-status-ok", canceled: "bg-slate-400",
};

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** Hora em Brasília, "14:30". */
export const hourOf = (iso: string) => TIME.format(new Date(iso));

const LONG = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const shift = (day: string, n: number) => new Date(noon(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const clean = (s: string) => s.replaceAll(".", "").replace(/ de (?=\p{L}{3}$)/u, " ");

/** "Hoje, sexta-feira, 2 de janeiro". Com outro ano, entra o ano. */
export function dayTitle(day: string, today = todayIso()): string {
  const full = LONG.format(noon(day)) + (day.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${day.slice(0, 4)}`);
  const near = day === today ? "Hoje" : day === shift(today, 1) ? "Amanhã" : day === shift(today, -1) ? "Ontem" : null;
  return near ? `${near}, ${full}` : full.charAt(0).toUpperCase() + full.slice(1);
}

/** "hoje às 14:30", "amanhã às 08:00", "seg, 5 jan às 08:00". */
export function whenShort(iso: string, today = todayIso()): string {
  const day = isoDay(iso) ?? today;
  const label = day === today ? "hoje" : day === shift(today, 1) ? "amanhã" : day === shift(today, -1) ? "ontem"
    : day.slice(0, 4) === today.slice(0, 4) ? clean(SHORT.format(noon(day))) : formatDate(day);
  return `${label} às ${hourOf(iso)}`;
}

/** Início do dia em Brasília (ISO), deslocado em dias. */
export const dayStartIso = (day: string, offset = 0) => new Date(`${shift(day, offset)}T00:00:00-03:00`).toISOString();

/** Previsão de conclusão para a lista. Depois de pronto, ou sem previsão informada, não há o que mostrar. */
export function dueLabel(estimated: string | null, status: ServiceOrderStatus, now = new Date()): { late: boolean; text: string } | null {
  if (!estimated || stageOf(status) >= 4 || stageOf(status) < 0) return null;
  const late = new Date(estimated).getTime() < now.getTime();
  return { late, text: `${late ? "Prazo era" : "Previsão"} ${whenShort(estimated)}` };
}
