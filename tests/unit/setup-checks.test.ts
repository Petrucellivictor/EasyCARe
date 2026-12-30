import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { checkEnv, checkRemote, REQUIRED_MIGRATION, vapidPair } from "@/lib/setup/checks.mjs";

const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.assinatura`;
const strong = "k9Xw2mQz7Lr4Tn8Vb3Hc6Jd1Fs5Gp0Yq";
const pair = vapidPair();
const good = {
  NEXT_PUBLIC_APP_URL: "https://app.oficina.com.br", CRON_SECRET: strong, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc", SUPABASE_SECRET_KEY: "sb_secret_abcdef", DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  RESEND_API_KEY: "re_segredo123", EMAIL_FROM: "EasyCARe <a@oficina.com.br>", NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.publicKey, VAPID_PRIVATE_KEY: pair.privateKey, VAPID_SUBJECT: "mailto:a@oficina.com.br",
  ASAAS_API_KEY: "$aact_prod_segredo", ASAAS_BASE_URL: "https://api.asaas.com/v3", ASAAS_WEBHOOK_TOKEN: `${strong}w`, ANTHROPIC_API_KEY: "sk-ant-segredo",
};
const at = (env: Record<string, string | undefined>, label: string, production = true) => checkEnv(env, { production }).find((i) => i.label.includes(label))!;

describe("verificação da configuração", () => {
  it("tudo certo em produção", () => {
    expect(checkEnv(good, { production: true }).filter((i) => i.status !== "ok")).toEqual([]);
  });
  it("nunca devolve o valor de uma variável, nem quando está errada", () => {
    const wrong = { ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_vazou", CRON_SECRET: "curto-secreto", ASAAS_API_KEY: "chave-errada-xyz", DATA_ENCRYPTION_KEY: "errada-abc", VAPID_PRIVATE_KEY: "errada-def", ANTHROPIC_API_KEY: "outra-ghi", RESEND_API_KEY: "outra-jkl", NEXT_PUBLIC_X: "sk-ant-exposta" };
    for (const env of [good, wrong]) {
      const text = JSON.stringify(checkEnv(env, { production: true }));
      for (const [k, v] of Object.entries(env)) if (!k.endsWith("_URL")) expect(text, k).not.toContain(v);
    }
  });
  it("acusa a chave secreta no lugar da pública, nova ou antiga", () => {
    for (const key of ["sb_secret_x", jwt("service_role")]) expect(at({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key }, "Chave pública").detail).toMatch(/PERIGO/);
    expect(at({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt("anon") }, "Chave pública").status).toBe("warn");
    expect(at({ ...good, SUPABASE_SECRET_KEY: "sb_publishable_x" }, "Chave secreta").status).toBe("fail");
    expect(at({ ...good, NEXT_PUBLIC_COPIA: good.SUPABASE_SECRET_KEY }, "Segredos fora").detail).toContain("NEXT_PUBLIC_COPIA");
  });
  it("endereço, tarefa diária e criptografia", () => {
    for (const u of ["http://app.oficina.com.br", "https://localhost", "https://seu-dominio.com.br", "app.oficina", undefined]) expect(at({ ...good, NEXT_PUBLIC_APP_URL: u }, "Endereço do app").status, String(u)).toBe("fail");
    expect(at({ ...good, NEXT_PUBLIC_APP_URL: "http://localhost:3000" }, "Endereço do app", false).status).toBe("ok");
    for (const c of ["abc", "a".repeat(40), `${strong} x`, undefined]) expect(at({ ...good, CRON_SECRET: c }, "tarefa diária").status).toBe("fail");
    expect(at({ ...good, DATA_ENCRYPTION_KEY: "abc" }, "criptografia").status).toBe("fail");
    expect(at({ ...good, DATA_ENCRYPTION_KEY: "" }, "criptografia").status).toBe("off");
  });
  it("par VAPID trocado e opcionais desligados", () => {
    expect(at({ ...good, VAPID_PRIVATE_KEY: vapidPair().privateKey }, "VAPID").detail).toContain("mesmo par");
    // O .env.example já traz VAPID_SUBJECT e EMAIL_FROM: sozinhos, não ligam nada.
    const base = { ...good, NEXT_PUBLIC_VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "", RESEND_API_KEY: "", ASAAS_API_KEY: "", ASAAS_WEBHOOK_TOKEN: "", ANTHROPIC_API_KEY: "" };
    expect(checkEnv(base, { production: true }).filter((i) => i.status === "off")).toHaveLength(4);
  });
  it("Asaas: chave e endereço do mesmo ambiente", () => {
    expect(at({ ...good, ASAAS_BASE_URL: undefined }, "Cobrança").status).toBe("fail");
    expect(at({ ...good, ASAAS_API_KEY: "$aact_hmlg_x" }, "Cobrança").status).toBe("fail");
    expect(at({ ...good, ASAAS_API_KEY: "$aact_hmlg_x", ASAAS_BASE_URL: undefined }, "Cobrança").status).toBe("warn");
    expect(at(good, "Cobrança", false).status).toBe("warn");
    expect(at({ ...good, ASAAS_API_KEY: "" }, "Cobrança").fix).toContain("\\$");
    expect(at({ ...good, ASAAS_WEBHOOK_TOKEN: good.ASAAS_API_KEY }, "webhook").status).toBe("fail");
  });
  it("a migration exigida é a última do projeto", () => {
    const last = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort().at(-1)!;
    expect(last.startsWith(REQUIRED_MIGRATION), `Atualize REQUIRED_MIGRATION em src/lib/setup/checks.mjs para ${last}`).toBe(true);
  });
});

describe("verificação pela rede", () => {
  const status = { migrations: [REQUIRED_MIGRATION], tables: 80, tables_without_rls: [], buckets: ["vehicle-files", "listing-photos", "listing-verification", "workshop-files"].map((id) => ({ id, public: false })), super_admins: 1, super_admins_mfa: 1, priced_plans: 1, demo_data: false };
  const run = async (over: object, http: { settings?: Response; rpc?: Response } = {}) => {
    const f = vi.fn(async (u: string | URL | Request) => String(u).includes("/auth/") ? http.settings ?? Response.json({ mailer_autoconfirm: false }) : http.rpc ?? Response.json({ ...status, ...over }));
    const items = await checkRemote(good, { production: true, fetch: f as typeof fetch });
    return { bad: items.filter((i) => i.status !== "ok").map((i) => i.label), text: JSON.stringify(items) };
  };
  it("banco em ordem", async () => { expect((await run({})).bad).toEqual([]); });
  it("cada problema aparece no item certo", async () => {
    expect((await run({ migrations: ["1"] })).bad).toEqual(["Banco atualizado"]);
    expect((await run({ tables_without_rls: ["x"] })).bad).toEqual(["Proteção das tabelas (RLS)"]);
    expect((await run({ buckets: [...status.buckets, { id: "y", public: true }] })).bad).toEqual(["Arquivos privados"]);
    expect((await run({ super_admins: 0 })).bad).toEqual(["Super administrador"]);
    expect((await run({ super_admins_mfa: 0 })).bad).toEqual(["Super administrador"]);
    expect((await run({ demo_data: true, priced_plans: 0 })).bad).toEqual(["Preço dos planos", "Dados de demonstração"]);
    expect((await run({}, { settings: Response.json({ mailer_autoconfirm: true }) })).bad).toEqual(["Confirmação de e-mail"]);
    expect((await run({}, { rpc: Response.json({}, { status: 404 }) })).bad).toEqual(["Banco atualizado"]);
    expect((await run({}, { rpc: Response.json({}, { status: 401 }) })).bad).toEqual(["Chave secreta aceita"]);
  });
});

describe("npm run chaves", () => {
  it("gera valores novos que passam na verificação", () => {
    const keys = () => Object.fromEntries(execFileSync("node", ["scripts/chaves.mjs"], { encoding: "utf8" }).split("\n").flatMap((l) => { const m = /^([A-Z_]+)=(\S+)$/.exec(l); return m ? [[m[1], m[2]]] : []; }));
    const a = keys(), b = keys();
    expect(Object.keys(a)).toEqual(["CRON_SECRET", "DATA_ENCRYPTION_KEY", "ASAAS_WEBHOOK_TOKEN", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"]);
    for (const k of Object.keys(a)) expect(a[k]).not.toBe(b[k]);
    expect(checkEnv({ ...good, ...a }, { production: true }).filter((i) => i.status !== "ok")).toEqual([]);
  });
});
