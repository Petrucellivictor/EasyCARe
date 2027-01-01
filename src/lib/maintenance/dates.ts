/**
 * Utilitários de data "somente dia" (YYYY-MM-DD) em UTC, para que o cálculo
 * de vencimentos não dependa do fuso horário do servidor.
 */
const DAY_MS = 86_400_000;

export type IsoDate = string; // YYYY-MM-DD

export function toIsoDate(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

export function parseIsoDate(s: IsoDate | Date): Date {
  if (s instanceof Date) return new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) throw new Error(`Data inválida: ${s}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

const BRASILIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
/** Dia em Brasília de um instante. Uma data sem hora volta igual: às 21h o dia em UTC já é o seguinte. */
export function brasiliaDay(s: string): IsoDate {
  return s.length > 10 ? BRASILIA.format(new Date(s)) : toIsoDate(parseIsoDate(s));
}

export function addDays(d: IsoDate, days: number): IsoDate {
  return toIsoDate(new Date(parseIsoDate(d).getTime() + days * DAY_MS));
}

/** Soma meses de calendário, ajustando para o último dia do mês quando necessário (31/01 + 1 mês = 28/02). */
export function addMonths(d: IsoDate, months: number): IsoDate {
  const base = parseIsoDate(d);
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth() + months;
  const day = base.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return toIsoDate(new Date(Date.UTC(y, m, Math.min(day, lastDay))));
}

/** Diferença em dias inteiros: b - a. */
export function diffDays(a: IsoDate, b: IsoDate): number {
  return Math.round((parseIsoDate(b).getTime() - parseIsoDate(a).getTime()) / DAY_MS);
}

export function minDate(a: IsoDate | null, b: IsoDate | null): IsoDate | null {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}
