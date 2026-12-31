import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const names = (dir: string) => readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md").map((f) => f.replace(".md", "")).sort();

describe("equipe de agentes", () => {
  const cargos = names("nucleo/agentes");
  it("todo cargo tem instruções, e toda instrução tem cargo", () => {
    expect(names(".claude/agents")).toEqual(cargos);
  });
  it("o nome do agente é o nome do arquivo", () => {
    for (const n of cargos) expect(readFileSync(`.claude/agents/${n}.md`, "utf8")).toMatch(new RegExp(`^name: ${n}$`, "m"));
  });
  it("toda ata está no índice de reuniões, e todo item do índice existe", () => {
    const index = readFileSync("nucleo/reunioes/README.md", "utf8");
    const linked = [...index.matchAll(/\((\d{4}-\d{2}-\d{2}-[\w-]+\.md)\)/g)].map((m) => m[1]).sort();
    expect(linked).toEqual(readdirSync("nucleo/reunioes").filter((f) => /^\d{4}/.test(f)).sort());
    for (const f of linked) expect(existsSync(`nucleo/reunioes/${f}`)).toBe(true);
  });
});
