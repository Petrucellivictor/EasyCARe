/** Paginação por cursor opaco. Vale para listas ordenadas por id ou por data + id. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;
export function parseLimit(raw: string | null): number | null {
  if (raw === null) return DEFAULT_LIMIT;
  const n = Number(raw);
  return /^\d{1,3}$/.test(raw) && n >= 1 && n <= MAX_LIMIT ? n : null;
}

export const encodeCursor = (parts: string[]) => Buffer.from(parts.join("|")).toString("base64url");
/** Confere cada parte: o cursor entra em filtros do banco. */
export function decodeCursor(raw: string, shape: "id" | "date_id"): string[] | null {
  if (raw.length > 120) return null;
  const parts = Buffer.from(raw, "base64url").toString("utf8").split("|");
  if (shape === "id") return parts.length === 1 && isUuid(parts[0]) ? parts : null;
  return parts.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0]) && isUuid(parts[1]) ? parts : null;
}
/** Busca limit + 1 itens; o excedente só diz se há próxima página. */
export function page<T>(rows: T[], limit: number, cursorOf: (last: T) => string[]) {
  const data = rows.slice(0, limit);
  return { data, next_cursor: rows.length > limit ? encodeCursor(cursorOf(data[data.length - 1])) : null };
}
