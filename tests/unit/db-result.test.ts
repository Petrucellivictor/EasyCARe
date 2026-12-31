import { afterEach, describe, expect, it, vi } from "vitest";
import { mustData } from "@/lib/db-result";

afterEach(() => vi.restoreAllMocks());

describe("mustData", () => {
  it("devolve os dados, inclusive lista vazia e linha inexistente", () => {
    expect(mustData({ data: [1], error: null }, "x")).toEqual([1]);
    expect(mustData({ data: [], error: null }, "x")).toEqual([]);
    expect(mustData({ data: null, error: null }, "x")).toBeNull();
  });
  it("lança quando a consulta falha e não registra o detalhe do banco", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => mustData({ data: null, error: { code: "57014", message: "dado sensível" } }, "veículo")).toThrow("Falha ao consultar: veículo");
    expect(JSON.stringify(log.mock.calls)).not.toContain("sensível");
  });
});
