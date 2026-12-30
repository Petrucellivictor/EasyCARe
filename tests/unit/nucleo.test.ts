import { describe, expect, it } from "vitest";
// @ts-expect-error -- script em JavaScript puro, sem tipos
import { chunks, search, tokens } from "../../scripts/nucleo.mjs";

const docs = [
  ...chunks("nucleo/memoria/diario/2026-12-08.md", "# Diário\n## Banco\nLimite de veículos validado no gatilho.\n## Visual\nPaleta azul."),
  ...chunks("nucleo/memoria/diario/2026-12-09.md", "# Diário\n## Visual\nPaleta marinho e verde-água aprovada pelo Victor."),
];

describe("memória do núcleo", () => {
  it("ignora acento e plural", () => {
    expect(tokens("Previsões do Veículo")).toEqual(tokens("previsao veiculos"));
  });
  it("traz primeiro o trecho mais relevante", () => {
    expect(search(docs, "limite veiculo")[0]).toMatchObject({ title: "Banco", date: "2026-12-08" });
  });
  it("filtra por período e devolve vazio sem correspondência", () => {
    const hits = search(docs, "paleta", { since: "2026-12-09" });
    expect(hits).toHaveLength(1);
    expect(hits[0].text).toContain("marinho");
    expect(search(docs, "foguete")).toEqual([]);
  });
});
