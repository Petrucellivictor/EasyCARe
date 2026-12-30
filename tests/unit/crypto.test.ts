import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { randomBytes } from "node:crypto";
import { decryptField, encryptField } from "@/lib/crypto";

const k = randomBytes(32).toString("base64");

describe("criptografia de RENAVAM/chassi", () => {
  it("cifra e decifra, com IV aleatório", () => {
    const a = encryptField("12345678901", k);
    const b = encryptField("12345678901", k);
    expect(a).not.toBe(b);
    expect(a).not.toContain("12345678901");
    expect(decryptField(a, k)).toBe("12345678901");
  });
  it("rejeita adulteração e chave errada", () => {
    const c = encryptField("9BWZZZ377VT004251", k);
    const parts = c.split(".");
    parts[3] = Buffer.from("x").toString("base64url");
    expect(() => decryptField(parts.join("."), k)).toThrow();
    expect(() => decryptField(c, randomBytes(32).toString("base64"))).toThrow();
  });
});
