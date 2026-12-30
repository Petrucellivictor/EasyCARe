/**
 * Confere a configuração e diz o que falta. Nunca mostra o valor de uma variável.
 *   npm run verificar                                          lê o ambiente e o .env.local
 *   npm run verificar -- --producao --arquivo .env.producao    confere o que vai para o ar
 *   npm run verificar -- --sem-rede                            só as variáveis
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkEnv, checkRemote, STATUS_TEXT } from "../src/lib/setup/checks.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const file = args.includes("--arquivo") ? args[args.indexOf("--arquivo") + 1] : null;
const unknown = args.find((a, i) => !["--producao", "--sem-rede", "--arquivo"].includes(a) && args[i - 1] !== "--arquivo");
if (unknown || (args.includes("--arquivo") && !file)) {
  console.error("Uso: npm run verificar -- [--producao] [--arquivo caminho] [--sem-rede]");
  process.exit(2);
}

/** O arquivo informado vale sozinho e ao pé da letra, como ao colar na hospedagem. */
function readLiteral(p) {
  const out = {};
  for (const line of readFileSync(p, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const q = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(m[2]);
    out[m[1]] = q ? q[2] : m[2].replace(/(^|\s)#.*$/, "").trim();
  }
  return out;
}

let env;
if (file) {
  const p = path.resolve(process.cwd(), file);
  if (!existsSync(p)) { console.error(`Arquivo não encontrado: ${file}`); process.exit(2); }
  env = readLiteral(p);
} else {
  // O mesmo leitor do Next.js, para enxergar exatamente o que o app enxerga (inclusive o problema do $).
  const { default: nextEnv } = await import("@next/env");
  env = nextEnv.loadEnvConfig(root, true, { info() {}, error: console.error }).combinedEnv;
}

const production = flag("--producao") || env.VERCEL_ENV === "production";
const localMigrations = readdirSync(path.join(root, "supabase/migrations")).map((f) => /^(\d{14})_.*\.sql$/.exec(f)?.[1]).filter(Boolean).sort();
const items = [...checkEnv(env, { production }), ...(flag("--sem-rede") ? [] : await checkRemote(env, { production, localMigrations }))];

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = { ok: 32, warn: 33, fail: 31, off: 90 };
console.log(`\nEasyCARe: verificação da configuração (${production ? "produção" : "desenvolvimento"})`);
console.log(`Lendo ${file ?? "as variáveis do ambiente e o .env.local"}. Nenhum segredo é mostrado aqui.`);
for (const group of [...new Set(items.map((i) => i.group))]) {
  console.log(`\n${group}`);
  for (const i of items.filter((x) => x.group === group)) {
    const tag = `[${STATUS_TEXT[i.status]}]`.padEnd(12);
    console.log(`  ${color ? `\x1b[${paint[i.status]}m${tag}\x1b[0m` : tag} ${i.label}\n               ${i.detail}${i.fix && i.status !== "ok" ? `\n               O que fazer: ${i.fix}` : ""}`);
  }
}
const n = (s) => items.filter((i) => i.status === s).length;
console.log(`\nResumo: ${n("ok")} OK, ${n("fail")} ${n("fail") === 1 ? "falta" : "faltas"}, ${n("warn")} de atenção, ${n("off")} opcionais desligados.`);
console.log(n("fail") ? "Corrija o que falta e rode de novo.\n" : "Nada obrigatório faltando.\n");
process.exitCode = n("fail") ? 1 : 0;
