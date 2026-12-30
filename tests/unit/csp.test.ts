import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCsp, THEME_BOOT_HASH } from "@/lib/csp";

describe("política de conteúdo", () => {
  it("libera o script de tema pelo hash do que está no layout", () => {
    const boot = /THEME_BOOT = `([^`]*)`/.exec(readFileSync("src/app/layout.tsx", "utf8"))![1];
    expect(THEME_BOOT_HASH).toBe(`sha256-${createHash("sha256").update(boot).digest("base64")}`);
  });
  it("não libera script solto e aponta só para o Supabase do projeto", () => {
    const csp = buildCsp("abc", { supabaseUrl: "https://x.supabase.co", https: true, dev: false });
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain("'nonce-abc'");
    expect(script).not.toMatch(/unsafe/);
    expect(csp).toContain("connect-src 'self' https://x.supabase.co wss://x.supabase.co;");
    expect(csp).toContain("img-src 'self' data: blob: https://x.supabase.co;");
    expect(csp).toContain("upgrade-insecure-requests");
  });
});
