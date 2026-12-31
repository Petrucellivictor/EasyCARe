import { afterEach, describe, expect, it, vi } from "vitest";

async function robots(value: string | undefined) {
  vi.resetModules();
  vi.stubEnv("ALLOW_INDEXING", value);
  const { default: config } = await import("../../next.config");
  const rules = await config.headers!();
  expect(rules.map((r) => r.source)).toEqual(["/:path*"]);
  expect(rules[0].headers.some((h) => h.key === "X-Frame-Options")).toBe(true);
  return rules[0].headers.find((h) => h.key === "X-Robots-Tag")?.value;
}

describe("buscadores", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("site fora da busca por padrão e com qualquer valor que não seja true", async () => {
    for (const v of [undefined, "", "false", "1", "TRUE"]) expect(await robots(v), String(v)).toBe("noindex, nofollow");
  });
  it("ALLOW_INDEXING=true libera", async () => {
    expect(await robots("true")).toBeUndefined();
  });
});
