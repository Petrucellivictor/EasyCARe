import type { OpeningHours, Weekday } from "@/lib/types";

/** Horário de funcionamento (horário de Brasília, DT-010). Regras puras; o banco valida o mesmo formato. */
export const WEEKDAYS: { id: Weekday; label: string; short: string }[] = [
  { id: "mon", label: "Segunda", short: "seg" }, { id: "tue", label: "Terça", short: "ter" }, { id: "wed", label: "Quarta", short: "qua" },
  { id: "thu", label: "Quinta", short: "qui" }, { id: "fri", label: "Sexta", short: "sex" }, { id: "sat", label: "Sábado", short: "sáb" },
  { id: "sun", label: "Domingo", short: "dom" },
];
const START = /^([01]\d|2[0-3]):[0-5]\d$/;
const END = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

export function hasOpeningHours(h: OpeningHours | null | undefined): boolean {
  return Object.values(h ?? {}).some((d) => Array.isArray(d) && d.length > 0);
}

/** Lê os campos `h:<dia>:<n>:<a|b>` do formulário. Período pela metade ou invertido vira erro. */
export function readOpeningHours(form: FormData): { hours: OpeningHours } | { error: string } {
  const hours: OpeningHours = {};
  for (const { id, label } of WEEKDAYS) {
    if (form.get(`h:${id}:open`) !== "1") continue;
    const periods: [string, string][] = [];
    for (const n of [0, 1]) {
      const a = String(form.get(`h:${id}:${n}:a`) ?? "").trim();
      const rawB = String(form.get(`h:${id}:${n}:b`) ?? "").trim();
      if (!a && !rawB) continue;
      const b = rawB === "00:00" ? "24:00" : rawB;
      if (!START.test(a) || !END.test(b)) return { error: `${label}: preencha início e fim do período.` };
      if (a >= b) return { error: `${label}: o fim precisa ser depois do início.` };
      periods.push([a, b]);
    }
    periods.sort((x, y) => x[0].localeCompare(y[0]));
    if (periods.some((p, i) => i > 0 && p[0] < periods[i - 1][1])) return { error: `${label}: os períodos se sobrepõem.` };
    if (periods.length === 0) return { error: `${label}: informe o horário ou desmarque o dia.` };
    hours[id] = periods;
  }
  return { hours };
}

function brasilia(now: Date): { idx: number; time: string } {
  const d = new Date(now.getTime() - 3 * 3_600_000);
  return { idx: (d.getUTCDay() + 6) % 7, time: d.toISOString().slice(11, 16) };
}

/** "Aberta até 18:00", "Abre às 13:00", "Abre seg às 08:00". Null quando não há horário configurado. */
export function openStatus(h: OpeningHours | null | undefined, now = new Date()): { open: boolean; label: string } | null {
  if (!h || !hasOpeningHours(h)) return null;
  const { idx, time } = brasilia(now);
  const today = h[WEEKDAYS[idx].id] ?? [];
  const current = today.find(([a, b]) => time >= a && time < b);
  if (current) return { open: true, label: current[1] === "24:00" ? "Aberta até meia-noite" : `Aberta até ${current[1]}` };
  const later = today.find(([a]) => a > time);
  if (later) return { open: false, label: `Fechada, abre às ${later[0]}` };
  for (let i = 1; i <= 7; i++) {
    const day = WEEKDAYS[(idx + i) % 7];
    const first = h[day.id]?.[0];
    if (first) return { open: false, label: `Fechada, abre ${i === 1 ? "amanhã" : day.short} às ${first[0]}` };
  }
  return null;
}

export function periodsLabel(p: [string, string][] | undefined): string {
  return p?.length ? p.map(([a, b]) => `${a} às ${b}`).join(" e ") : "Fechada";
}

/** Dia da semana atual em Brasília. */
export function todayWeekday(now = new Date()): Weekday {
  return WEEKDAYS[brasilia(now).idx].id;
}

const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/**
 * Aviso (nunca bloqueio) quando o horário proposto cai fora do expediente. `local` é o valor do <input type="datetime-local">
 * (horário de Brasília). Null: dentro do expediente, sem horário configurado ou valor incompleto.
 * Serviço mais longo que o período aberto pode começar na abertura, como nas vagas mostradas ao cliente.
 */
export function proposalHoursWarning(h: OpeningHours | null | undefined, local: string, durationMinutes: number): string | null {
  if (!h || !hasOpeningHours(h) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local)) return null;
  const date = new Date(`${local.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const day = WEEKDAYS[(date.getUTCDay() + 6) % 7];
  const periods = h[day.id] ?? [];
  if (periods.length === 0) return `a oficina não abre neste dia (${day.label.toLowerCase()}).`;
  const start = minutesOf(local.slice(11, 16));
  const period = periods.find(([a, b]) => start >= minutesOf(a) && start < minutesOf(b));
  if (!period) return `o horário está fora do expediente (${day.label.toLowerCase()}: ${periodsLabel(periods)}).`;
  const [open, close] = [minutesOf(period[0]), minutesOf(period[1])];
  if (start + durationMinutes <= close || (start === open && durationMinutes > close - open)) return null;
  return `o serviço dura ${minutesLabel(durationMinutes)} e passa do fim do expediente, às ${period[1]}.`;
}

export interface Slot { starts_at: string; free: number }
/** Agrupa vagas pelo dia civil de Brasília. */
export function groupSlotsByDay(slots: Slot[]): Map<string, { time: string; starts_at: string; free: number }[]> {
  const out = new Map<string, { time: string; starts_at: string; free: number }[]>();
  for (const s of slots) {
    const local = new Date(new Date(s.starts_at).getTime() - 3 * 3_600_000).toISOString();
    const day = local.slice(0, 10);
    const list = out.get(day) ?? [];
    list.push({ time: local.slice(11, 16), starts_at: s.starts_at, free: s.free });
    out.set(day, list);
  }
  return out;
}

export function addDaysIso(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** 45 → "45 min", 90 → "1 h 30 min". */
export function minutesLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}
