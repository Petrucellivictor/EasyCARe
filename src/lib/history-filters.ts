import { isUuid } from "@/lib/listings";
import { SYSTEM_LABEL } from "@/lib/labels";

/** Filtros do histórico: os mesmos na tela e no CSV. */
export interface HistoryFilters { veiculo?: string; de?: string; ate?: string; sistema?: string; q?: string }
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v: string) => DATE.test(v) && !Number.isNaN(Date.parse(v));

export function parseHistoryFilters(raw: Record<string, string | undefined>): { filters: HistoryFilters } | { error: string } {
  const f: HistoryFilters = {};
  if (raw.veiculo) { if (!isUuid(raw.veiculo)) return { error: "Veículo inválido." }; f.veiculo = raw.veiculo; }
  if (raw.de) { if (!isDate(raw.de)) return { error: "Data inicial inválida." }; f.de = raw.de; }
  if (raw.ate) { if (!isDate(raw.ate)) return { error: "Data final inválida." }; f.ate = raw.ate; }
  if (raw.sistema) { if (!Object.hasOwn(SYSTEM_LABEL, raw.sistema)) return { error: "Sistema inválido." }; f.sistema = raw.sistema; }
  const q = raw.q?.replace(/[%_\\*]/g, "").trim().slice(0, 160);
  if (q) f.q = q;
  return { filters: f };
}

interface Filterable { filter(column: string, operator: string, value: string): unknown }
export function applyHistoryFilters<Q extends Filterable>(query: Q, f: HistoryFilters): Q {
  let q: Filterable = query;
  const add = (column: string, op: string, value?: string) => { if (value) q = q.filter(column, op, value) as Filterable; };
  add("vehicle_id", "eq", f.veiculo);
  add("performed_at", "gte", f.de);
  add("performed_at", "lte", f.ate);
  add("title", "ilike", f.q && `%${f.q}%`);
  return q as Q;
}
