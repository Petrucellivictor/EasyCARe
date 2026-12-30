import { randomBytes } from "node:crypto";
import { hashToken } from "@/lib/tokens";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const short = (n: number) => Array.from(randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join("");

export const API_SCOPES = ["read", "write:odometer"] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const SCOPE_LABEL: Record<ApiScope, string> = { read: "Consultar veículos, previsões e histórico", "write:odometer": "Enviar quilometragem" };

/** O segredo tem 256 bits; o prefixo só serve para reconhecer a chave na lista. */
function generate(kind: "ec_live" | "ec_tel") {
  const prefix = `${kind}_${short(8)}`;
  const secret = `${prefix}_${randomBytes(32).toString("base64url")}`;
  return { prefix, secret, hash: hashToken(secret) };
}
export const newApiKey = () => generate("ec_live");
export const newTelemetryToken = () => generate("ec_tel");
export const KEY_FORMAT = { api: /^ec_live_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{43}$/, telemetry: /^ec_tel_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{43}$/ } as const;
