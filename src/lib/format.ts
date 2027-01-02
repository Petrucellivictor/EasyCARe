const nf = new Intl.NumberFormat("pt-BR");
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatKm = (n: number | null | undefined) => (n == null ? "—" : `${nf.format(Math.round(n))} km`);
/** Quanto falta para o limite por km: "em 1.200 km", "agora" ou "passou 7.714 km". */
export function relativeKm(n: number): string {
  const km = Math.round(n);
  return km === 0 ? "agora" : km > 0 ? `em ${formatKm(km)}` : `passou ${formatKm(-km)}`;
}
export const formatNumber = (n: number) => nf.format(n);
export const formatBRL = (cents: number | null | undefined) => (cents == null ? "—" : brl.format(cents / 100));

const dayInSp = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * Data civil AAAA-MM-DD. Data pura (vencimento, data do serviço) volta como está;
 * timestamp vira o dia em Brasília, porque às 22h daqui o UTC já está no dia seguinte.
 */
export function isoDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dayInSp.format(d);
}

/** Data pura ou timestamp → dd/mm/aaaa (timestamp no horário de Brasília). */
export function formatDate(iso: string | null | undefined): string {
  return isoDay(iso)?.split("-").reverse().join("/") ?? "—";
}

/** Só a palavra, no singular ou no plural: `${n} ${plural(n, "veículo", "veículos")}`. */
export const plural = (n: number, one: string, many: string) => (Math.abs(n) === 1 ? one : many);

export function formatPlate(p: string | null | undefined): string {
  if (!p) return "Sem placa";
  return /^[A-Z]{3}[0-9]{4}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p;
}

export function relativeDays(days: number | null | undefined): string {
  if (days == null) return "—";
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "ontem";
  return days > 0 ? `em ${nf.format(days)} dias` : `há ${nf.format(-days)} dias`;
}

export function vehicleLabel(v: { make_name: string; model_name: string; model_year?: number | null }) {
  return `${v.make_name} ${v.model_name}${v.model_year ? ` ${v.model_year}` : ""}`;
}

export function todayIso(): string {
  // data civil no Brasil (America/Sao_Paulo)
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

const dtf = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Timestamp → "dd/mm/aaaa, hh:mm" no horário de Brasília. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : dtf.format(d);
}

/** Timestamp → "dd/mm/aaaa" no horário de Brasília. */
export const formatDay = formatDate;

/**
 * Valor de <input type="datetime-local"> interpretado no horário de Brasília (UTC−03:00,
 * sem horário de verão desde 2019) → ISO UTC. Retorna null se inválido.
 */
export function brasiliaLocalToIso(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const d = new Date(`${value.length === 16 ? `${value}:00` : value}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → valor para <input type="datetime-local"> no horário de Brasília. */
export function isoToBrasiliaLocal(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

/** Total de um item de orçamento em centavos. */
export function itemTotalCents(i: { quantity: number | string; unit_price_cents: number }): number {
  // Em centésimos inteiros: 0,29 × 14,50 em ponto flutuante arredonda para baixo, e o banco, para cima.
  return Math.round((Math.round(Number(i.quantity) * 100) * i.unit_price_cents) / 100);
}
/** Último dia inteiro antes de um limite: período que acaba à 0h do dia 30 vale até o dia 29. */
export const formatLastDay = (end: string | null | undefined) => (end ? formatDate(new Date(Date.parse(end) - 1).toISOString()) : "—");
export const nowMs = () => Date.now();
