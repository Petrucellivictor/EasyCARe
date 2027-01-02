import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

function parse(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && m[2] !== "") out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

/** Chaves públicas e secretas do Supabase local, no formato que o app espera. */
function fromSupabaseCli(): Record<string, string> {
  const s = parse(execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: process.platform === "win32" }));
  return {
    NEXT_PUBLIC_SUPABASE_URL: s.API_URL ?? "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: s.PUBLISHABLE_KEY ?? s.ANON_KEY ?? "",
    SUPABASE_SECRET_KEY: s.SECRET_KEY ?? s.SERVICE_ROLE_KEY ?? "",
  };
}

const NEEDED = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"] as const;

/**
 * Monta o ambiente dos testes e o publica em process.env (os workers herdam).
 * Só aceita Supabase local: a suíte cria usuários e muda papéis com a chave secreta.
 */
export function loadE2eEnv(baseURL: string): Record<string, string> {
  const file = path.resolve(process.cwd(), ".env.local");
  const local = existsSync(file) ? parse(readFileSync(file, "utf8")) : {};
  const get = (k: string) => process.env[k] || local[k] || "";
  let env: Record<string, string> = Object.fromEntries(NEEDED.map((k) => [k, get(k)]));
  if (NEEDED.some((k) => !env[k])) {
    try { env = fromSupabaseCli(); } catch { /* a mensagem abaixo explica o que fazer */ }
  }
  if (NEEDED.some((k) => !env[k])) throw new Error("Supabase local não encontrado. Rode `npm run db:start` (Docker ligado) e tente de novo.");
  if (!["localhost", "127.0.0.1"].includes(new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname)) {
    throw new Error(`Os testes de ponta a ponta só rodam no Supabase local, e NEXT_PUBLIC_SUPABASE_URL aponta para ${env.NEXT_PUBLIC_SUPABASE_URL}.`);
  }
  env.NEXT_PUBLIC_APP_URL = baseURL;
  env.CRON_SECRET = get("CRON_SECRET") || "e2e-cron-secret";
  env.DATA_ENCRYPTION_KEY = get("DATA_ENCRYPTION_KEY") || createHash("sha256").update("easycare-e2e").digest("base64");
  // assinatura.spec.ts sobe um servidor neste endereço; fora dele nada chama o gateway.
  env.ASAAS_BASE_URL = `http://127.0.0.1:${process.env.E2E_ASAAS_PORT ?? "3197"}`;
  env.ASAAS_API_KEY = "e2e-asaas";
  env.ASAAS_WEBHOOK_TOKEN = "e2e-asaas-webhook";
  // assistente.spec.ts sobe um servidor neste endereço. Fora dos testes, sem ANTHROPIC_API_KEY o assistente fica desligado.
  env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${process.env.E2E_AI_PORT ?? "3198"}`;
  env.ANTHROPIC_API_KEY = "e2e-anthropic";
  // cadastros.spec.ts sobe um servidor neste endereço: os testes não chamam o ViaCEP nem a BrasilAPI.
  env.CEP_BASE_URL = `http://127.0.0.1:${process.env.E2E_LOOKUP_PORT ?? "3199"}/cep`;
  env.CNPJ_BASE_URL = `http://127.0.0.1:${process.env.E2E_LOOKUP_PORT ?? "3199"}/cnpj`;
  env.E2E_RUN = process.env.E2E_RUN || Date.now().toString(36);
  Object.assign(process.env, env);
  return env;
}

export function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável ausente nos testes: ${name}`);
  return v;
}
