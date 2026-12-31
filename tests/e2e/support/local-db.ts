import { execFileSync } from "node:child_process";

const DEFAULT_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const LOCAL = ["localhost", "127.0.0.1", "::1"];

/** Argumentos e ambiente do psql, só para banco nesta máquina. Os testes desligam travas e apagam dados direto no Postgres. */
export function localPsql(raw: string | undefined = process.env.E2E_DB_URL, env: NodeJS.ProcessEnv = process.env) {
  const refuse = (why: string) => new Error(`E2E_DB_URL recusada: ${why}. Os testes só mexem no banco local.`);
  let url: URL;
  try { url = new URL(raw || DEFAULT_URL); } catch { throw refuse("endereço inválido"); }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw refuse("use postgresql://");
  // Parâmetros como ?host= e ?hostaddr= trocam o servidor sem mudar o endereço.
  if (url.search || url.hash) throw refuse("sem parâmetros depois do nome do banco");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL.includes(host)) throw refuse(`o servidor precisa ser ${LOCAL.join(", ")}`);
  const database = decodeURIComponent(url.pathname.slice(1)) || "postgres";
  // Como nome de banco, o psql aceita outro endereço inteiro.
  if (!/^\w+$/.test(database)) throw refuse("nome de banco inválido");
  // PGHOSTADDR, PGSERVICE, PGOPTIONS e afins também mudam a conexão: nenhum PG* do terminal passa.
  const clean = Object.fromEntries(Object.entries(env).filter(([k]) => !k.toUpperCase().startsWith("PG"))) as NodeJS.ProcessEnv;
  return {
    args: ["-X", "-h", host, "-p", url.port || "5432", "-U", decodeURIComponent(url.username) || "postgres", "-d", database, "-v", "ON_ERROR_STOP=1"],
    env: { ...clean, PGPASSWORD: decodeURIComponent(url.password) },
  };
}

/** Roda SQL no Postgres local e devolve a saída sem cabeçalho. */
export function sql(query: string): string {
  const { args, env } = localPsql();
  return execFileSync("psql", [...args, "-qAtc", query], { encoding: "utf8", env, stdio: ["ignore", "pipe", "inherit"] });
}
