/** Estoque de peças da oficina. O saldo e as regras ficam no banco (DT-044). */
export interface PartRow {
  id: string; name: string; brand: string | null; reference: string | null; location: string | null; catalog_id: string | null;
  price_cents: number; min_quantity: number; quantity: number; reserved: number; free: number; low: boolean; is_active: boolean;
}
export const MOVE_KINDS = ["in", "out", "count"] as const;
export type MoveKind = (typeof MOVE_KINDS)[number] | "order";
export const MOVE_LABEL: Record<MoveKind, string> = { in: "Entrada", out: "Saída", count: "Contagem", order: "Usada na OS" };

const QTY = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
export const formatQty = (n: number | string) => QTY.format(Number(n)).replace("-", "−");
/** Diferença com sinal: "+5", "−2", "0". */
export const formatDelta = (n: number | string) => (Number(n) > 0 ? "+" : "") + formatQty(n);
export const partDetail = (p: Pick<PartRow, "brand" | "reference">) => [p.brand, p.reference && `ref. ${p.reference}`].filter(Boolean).join(", ");
/** Nome único para a lista de escolha: peças iguais de marcas diferentes não se confundem. */
export const partLabel = (p: Pick<PartRow, "name" | "brand" | "reference">) => [p.name, partDetail(p)].filter(Boolean).join(", ");
