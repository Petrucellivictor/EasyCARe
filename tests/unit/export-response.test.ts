import { describe, expect, it } from "vitest";
import { fileResponse } from "@/lib/export-response";

describe("arquivo exportado em pedaços", () => {
  it("entrega tudo, sem quebrar acentos, em pedaços pequenos e sem tamanho declarado", async () => {
    const text = "\uFEFF" + "manutenção;ç🚗".repeat(400_000);
    const res = fileResponse(text, "text/csv; charset=utf-8", "a.csv");
    expect(res.headers.get("content-length")).toBeNull();
    const parts: Uint8Array[] = [];
    const reader = res.body!.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) parts.push(r.value);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(64 * 1024);
    const all = Buffer.concat(parts);
    expect(all.length).toBeGreaterThan(4.5 * 1024 * 1024);
    expect(all.equals(Buffer.from(text))).toBe(true);
  });
  it("arquivo vazio também termina", async () => expect(await fileResponse("", "text/csv", "a.csv").text()).toBe(""));
});
