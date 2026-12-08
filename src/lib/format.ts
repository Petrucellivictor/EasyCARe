const nf = new Intl.NumberFormat("pt-BR");
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatKm = (n: number | null | undefined) => (n == null ? "—" : `${nf.format(Math.round(n))} km`);
export const formatNumber = (n: number) => nf.format(n);
export const formatBRL = (cents: number | null | undefined) => (cents == null ? "—" : brl.format(cents / 100));

/** Data ISO (YYYY-MM-DD ou timestamp) → dd/mm/aaaa, sem deslocamento de fuso. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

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

/** "R$ 1.234,56" ou "1234,56" → centavos. */
export function parseMoneyToCents(input: string | null | undefined): number {
  if (!input) return 0;
  const clean = input.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const v = Number.parseFloat(clean);
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : 0;
}

export function vehicleLabel(v: { make_name: string; model_name: string; model_year?: number | null }) {
  return `${v.make_name} ${v.model_name}${v.model_year ? ` ${v.model_year}` : ""}`;
}

export function todayIso(): string {
  // data civil no Brasil (America/Sao_Paulo)
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
