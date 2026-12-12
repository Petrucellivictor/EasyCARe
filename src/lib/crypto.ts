import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Criptografia de campos sensíveis (RENAVAM, chassi) com AES-256-GCM.
 * A chave fica FORA do banco (DATA_ENCRYPTION_KEY, 32 bytes em base64),
 * idealmente em um cofre (Vercel/Supabase Vault, AWS KMS...).
 * Formato: v1.<iv>.<tag>.<ciphertext> (base64url).
 */
function key(raw = process.env.DATA_ENCRYPTION_KEY): Buffer {
  if (!raw) throw new Error("DATA_ENCRYPTION_KEY não configurada.");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("DATA_ENCRYPTION_KEY deve ter 32 bytes (base64).");
  return k;
}

export function encryptField(plain: string, rawKey?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(rawKey), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function decryptField(payload: string, rawKey?: string): string {
  const [v, iv, tag, ct] = payload.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Formato cifrado inválido.");
  const decipher = createDecipheriv("aes-256-gcm", key(rawKey), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}
