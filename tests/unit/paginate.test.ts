import { describe, expect, it, vi } from "vitest";
import { applyHistoryFilters, parseHistoryFilters } from "@/lib/history-filters";
import { pageHref } from "@/components/ui/Pager";
import { chunks, fetchAll, fetchPage } from "@/lib/paginate";

const rows = Array.from({ length: 2505 }, (_, i) => i);

describe("fetchAll", () => {
  it("junta todas as páginas, mesmo quando o servidor corta em menos linhas", async () => {
    for (const cap of [1000, 400]) {
      expect(await fetchAll((from, to) => Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + cap)), error: null, count: rows.length }))).toEqual(rows);
    }
  });
  it("falha se uma página do meio falhar", async () => {
    await expect(fetchAll((from) => Promise.resolve(from === 0 ? { data: rows.slice(0, 1000), error: null, count: 2505 } : { data: null, error: { message: "caiu" } }))).rejects.toThrow("caiu");
  });
  it("recusa consulta sem total", async () => {
    await expect(fetchAll(() => Promise.resolve({ data: rows.slice(0, 1000), error: null }))).rejects.toThrow("total");
  });
});
it("divide listas", () => expect(chunks([1, 2, 3], 2)).toEqual([[1, 2], [3]]));

describe("fetchPage", () => {
  // Além do fim, o PostgREST responde com erro e sem total.
  const query = (from: number, to: number) => Promise.resolve(from >= 120
    ? { data: null, error: { code: "PGRST103", message: "Requested range not satisfiable" }, count: null }
    : { data: rows.slice(from, Math.min(to + 1, 120)), error: null, count: 120 });
  it("devolve a página pedida e o total", async () => {
    expect(await fetchPage("3", 50, query)).toEqual({ rows: rows.slice(100, 120), total: 120, page: 3, pages: 3 });
  });
  it("página inválida ou além do fim volta para a primeira", async () => {
    for (const raw of [undefined, "0", "-1", "abc", "1.5", "99"]) expect(await fetchPage(raw, 50, query)).toMatchObject({ page: 1, total: 120, rows: rows.slice(0, 50) });
  });
  it("lista vazia é uma página; erro nunca vira lista vazia", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fetchPage("1", 50, () => Promise.resolve({ data: [], error: null, count: 0 }))).toEqual({ rows: [], total: 0, page: 1, pages: 1 });
    await expect(fetchPage("1", 50, () => Promise.resolve({ data: null, error: { message: "caiu" }, count: null }))).rejects.toThrow();
  });
});

it("endereço da página mantém os filtros", () => {
  expect(pageHref("/x", { q: "óleo", aba: undefined }, 2)).toBe("/x?q=%C3%B3leo&p=2");
  expect(pageHref("/x", {}, 1)).toBe("/x");
});

it("busca do histórico não aceita curingas: tela, CSV e total usam o mesmo texto", () => {
  const parsed = parseHistoryFilters({ q: "5W*30%_" });
  const used: string[] = [];
  const q = { filter: (...a: string[]) => { used.push(a.join(" ")); return q; } };
  if ("filters" in parsed) applyHistoryFilters(q, parsed.filters);
  expect(used).toEqual(["title ilike %5W30%"]);
});
