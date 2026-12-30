import { describe, expect, it } from "vitest";
import { chunks, fetchAll } from "@/lib/paginate";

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
