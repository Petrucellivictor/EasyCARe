import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Token aleatório para links (convites). Apenas o hash é salvo no banco. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
