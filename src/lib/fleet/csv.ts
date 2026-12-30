/** CSV para planilhas em português: separador ";", BOM e proteção contra fórmulas. */
export function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  // Número negativo legítimo não é fórmula.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-\d+(,\d+)?$/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
export function toCsv(header: string[], rows: unknown[][]): string {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n");
}
export const csvMoney = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2).replace(".", ","));
const dayInSp = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
/** Timestamp → dia em Brasília (AAAA-MM-DD). Cortar o texto daria o dia em UTC, que vira às 21h daqui. */
export const csvDay = (ts: string | null | undefined) => (ts ? dayInSp.format(new Date(ts)) : "");
export function csvResponse(csv: string, fileName: string): Response {
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "no-store" },
  });
}
