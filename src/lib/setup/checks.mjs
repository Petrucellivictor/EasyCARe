/**
 * Verificação da configuração, usada por `npm run verificar` e por /admin/configuracao.
 * Regra: nenhum texto devolvido aqui contém o valor de uma variável. Só nome, situação e o que fazer.
 * JavaScript puro para o script rodar sem compilar. Tipos em checks.d.mts.
 */
import { createECDH } from "node:crypto";

/** Última migration de que este código depende. O teste unitário cobra a atualização. */
export const REQUIRED_MIGRATION = "20270102000300";
export const STATUS_TEXT = { ok: "OK", warn: "ATENÇÃO", fail: "FALTA", off: "DESLIGADO" };

const get = (env, k) => { const v = env[k]; return v && v.trim() !== "" ? v : undefined; };
const url = (v) => { try { return new URL(v); } catch { return null; } };
const isLocal = (u) => ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
const PLACEHOLDER = /seu-dominio|example\.com/i;

/** Papel de uma chave do Supabase: publicável, secreta ou desconhecida. Aceita as antigas (JWT). */
function supabaseKeyRole(key) {
  if (key.startsWith("sb_publishable_")) return "public";
  if (key.startsWith("sb_secret_")) return "secret";
  if (!key.startsWith("eyJ")) return "unknown";
  try {
    const role = JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString("utf8")).role;
    return role === "anon" ? "public-old" : role === "service_role" ? "secret-old" : "unknown";
  } catch { return "unknown"; }
}

/** Segredo gerado, não digitado: comprido, sem espaços e variado. */
function weakSecret(v) {
  if (/\s/.test(v)) return "tem espaço ou quebra de linha";
  if (!/^[\x21-\x7e]+$/.test(v)) return "tem letra acentuada ou símbolo que não pode ir no cabeçalho";
  if (v.length < 32) return "é curto (mínimo 32 caracteres)";
  if (new Set(v).size < 10) return "é repetitivo demais";
  return null;
}

export function vapidPair() {
  const e = createECDH("prime256v1");
  e.generateKeys();
  // A chave privada pode vir com menos de 32 bytes quando começa por zero.
  const priv = Buffer.concat([Buffer.alloc(32), e.getPrivateKey()]).subarray(-32);
  return { publicKey: e.getPublicKey().toString("base64url"), privateKey: priv.toString("base64url") };
}
function vapidError(pub, priv) {
  const a = Buffer.from(pub, "base64url"), b = Buffer.from(priv, "base64url");
  if (a.length !== 65 || a[0] !== 4) return "a chave pública não tem o formato certo";
  if (b.length !== 32) return "a chave privada não tem o formato certo";
  try {
    const e = createECDH("prime256v1");
    e.setPrivateKey(b);
    return e.getPublicKey().equals(a) ? null : "a pública e a privada não são do mesmo par";
  } catch { return "a chave privada é inválida"; }
}

export function checkEnv(env, { production = false } = {}) {
  /** @type {import("./checks.mjs").CheckItem[]} */
  const items = [];
  const add = (group, label, status, detail, fix) => { items.push({ group, label, status, detail, ...(fix ? { fix } : {}) }); };
  const KEYS = "npm run chaves";

  // ----- App -----
  const appUrl = get(env, "NEXT_PUBLIC_APP_URL"), app = appUrl && url(appUrl);
  const L1 = "Endereço do app (NEXT_PUBLIC_APP_URL)";
  if (!appUrl) add("App", L1, production ? "fail" : "warn", "Não definido. Os links dos e-mails apontariam para localhost.", "Coloque o endereço completo, por exemplo https://app.seudominio.com.br");
  else if (!app) add("App", L1, "fail", "Não é um endereço válido.", "Comece com https:// e não coloque espaço.");
  else if (production && (app.protocol !== "https:" || isLocal(app))) add("App", L1, "fail", "Em produção precisa ser o endereço público, com https.", "Troque pelo endereço do seu domínio, com https://");
  else if (PLACEHOLDER.test(appUrl)) add("App", L1, "fail", "Ainda é o endereço de exemplo.", "Troque pelo endereço do seu domínio.");
  else if (app.pathname !== "/" || app.search || appUrl.endsWith("/")) add("App", L1, "warn", "Tem barra ou caminho no final.", "Deixe só https://endereco, sem nada depois.");
  else add("App", L1, "ok", isLocal(app) ? "Endereço local, para desenvolvimento." : "Endereço público com https.");

  const cron = get(env, "CRON_SECRET"), weakCron = cron && weakSecret(cron);
  if (!cron) add("App", "Senha da tarefa diária (CRON_SECRET)", "fail", "Não definida. Alertas de manutenção, cancelamentos e limpeza não rodam.", `Rode ${KEYS} e copie o valor.`);
  else if (weakCron) add("App", "Senha da tarefa diária (CRON_SECRET)", production ? "fail" : "warn", `Fraca: ${weakCron}.`, `Rode ${KEYS} e use o valor novo.`);
  else add("App", "Senha da tarefa diária (CRON_SECRET)", "ok", "Definida e forte.");

  // ----- Supabase -----
  const sUrl = get(env, "NEXT_PUBLIC_SUPABASE_URL"), s = sUrl && url(sUrl);
  const WHERE = "No Supabase, abra Settings, API Keys.";
  if (!sUrl) add("Supabase", "Endereço (NEXT_PUBLIC_SUPABASE_URL)", "fail", "Não definido.", "No Supabase, use o botão Connect e copie a Project URL.");
  else if (!s) add("Supabase", "Endereço (NEXT_PUBLIC_SUPABASE_URL)", "fail", "Não é um endereço válido.", "Copie de novo a Project URL.");
  else if (production && (s.protocol !== "https:" || isLocal(s))) add("Supabase", "Endereço (NEXT_PUBLIC_SUPABASE_URL)", "fail", "Aponta para o banco local.", "Use a Project URL do projeto na nuvem.");
  else add("Supabase", "Endereço (NEXT_PUBLIC_SUPABASE_URL)", "ok", isLocal(s) ? "Banco local." : "Definido.");

  const pub = get(env, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), pubRole = pub && supabaseKeyRole(pub);
  const L2 = "Chave pública (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)";
  if (!pub) add("Supabase", L2, "fail", "Não definida.", `${WHERE} Copie a que começa com sb_publishable_`);
  else if (pubRole === "secret" || pubRole === "secret-old") add("Supabase", L2, "fail", "PERIGO: aqui está a chave SECRETA. Ela vai para o navegador de todo visitante e dá acesso total ao banco.", `Troque já pela que começa com sb_publishable_. Se o app já foi publicado assim, apague a chave secreta no Supabase e crie outra.`);
  else if (pubRole === "unknown") add("Supabase", L2, "fail", "Não parece uma chave do Supabase.", `${WHERE} Copie a que começa com sb_publishable_`);
  else if (pubRole === "public-old") add("Supabase", L2, "warn", "É a chave antiga (anon). O Supabase vai desativar esse tipo.", `${WHERE} Troque pela que começa com sb_publishable_`);
  else add("Supabase", L2, "ok", "É a chave pública.");

  const sec = get(env, "SUPABASE_SECRET_KEY"), secRole = sec && supabaseKeyRole(sec);
  const L3 = "Chave secreta (SUPABASE_SECRET_KEY)";
  if (!sec) add("Supabase", L3, "fail", "Não definida. Admin, avisos e pagamentos não funcionam.", `${WHERE} Copie a que começa com sb_secret_`);
  else if (secRole === "public" || secRole === "public-old") add("Supabase", L3, "fail", "Aqui está a chave pública.", "Coloque a que começa com sb_secret_");
  else if (secRole === "unknown") add("Supabase", L3, "fail", "Não parece uma chave do Supabase.", `${WHERE} Copie a que começa com sb_secret_`);
  else if (secRole === "secret-old") add("Supabase", L3, "warn", "É a chave antiga (service_role). O Supabase vai desativar esse tipo.", "Troque pela que começa com sb_secret_");
  else add("Supabase", L3, "ok", "É a chave secreta, só para o servidor.");

  // Segredo repetido em variável NEXT_PUBLIC_ vai parar no navegador.
  const SECRETS = ["SUPABASE_SECRET_KEY", "CRON_SECRET", "DATA_ENCRYPTION_KEY", "VAPID_PRIVATE_KEY", "ASAAS_API_KEY", "ASAAS_WEBHOOK_TOKEN", "ANTHROPIC_API_KEY", "RESEND_API_KEY"];
  const secretValues = SECRETS.map((k) => get(env, k)).filter(Boolean);
  const leaked = Object.keys(env).filter((k) => k.startsWith("NEXT_PUBLIC_") && k !== "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" && get(env, k)
    && (secretValues.includes(env[k]) || /^(sb_secret_|\$aact_|sk-ant-|re_)/.test(env[k])));
  if (leaked.length) add("App", "Segredos fora do navegador", "fail", `PERIGO: ${leaked.join(", ")} contém um segredo e tudo que começa com NEXT_PUBLIC_ vai para o navegador.`, "Apague essa variável e troque o segredo por um novo.");
  else add("App", "Segredos fora do navegador", "ok", "Nenhuma variável pública contém segredo.");

  // ----- Classificados -----
  const enc = get(env, "DATA_ENCRYPTION_KEY");
  const L4 = "Chave de criptografia (DATA_ENCRYPTION_KEY)";
  if (!enc) add("Opcionais", L4, "off", "Sem ela, ninguém consegue enviar anúncio de veículo para verificação.", `Rode ${KEYS} e copie o valor. Guarde uma cópia em lugar seguro.`);
  else if (Buffer.from(enc, "base64").length !== 32) add("Opcionais", L4, "fail", "Formato errado: precisa ter 32 bytes em base64.", `Rode ${KEYS} e copie o valor inteiro.`);
  else add("Opcionais", L4, "ok", "Formato certo. Não troque depois do primeiro anúncio: os dados já guardados não abririam mais.");

  // ----- E-mail -----
  const re = get(env, "RESEND_API_KEY"), from = get(env, "EMAIL_FROM");
  if (!re) add("Opcionais", "E-mail de avisos (Resend)", "off", "Os alertas aparecem só dentro do app.", "Crie a chave no Resend e preencha RESEND_API_KEY e EMAIL_FROM.");
  else if (!re.startsWith("re_")) add("Opcionais", "E-mail de avisos (Resend)", "fail", "RESEND_API_KEY não parece uma chave do Resend.", "Copie de novo a chave, que começa com re_");
  else if (!from || !/@[^\s>]+\.[^\s>]+/.test(from) || PLACEHOLDER.test(from)) add("Opcionais", "E-mail de avisos (Resend)", "fail", "Falta o remetente (EMAIL_FROM) ou ele ainda é o de exemplo.", 'Use um endereço do domínio verificado no Resend, por exemplo: EasyCARe <alertas@seudominio.com.br>');
  else add("Opcionais", "E-mail de avisos (Resend)", "ok", "Chave e remetente definidos.");

  // ----- Push -----
  const vp = get(env, "NEXT_PUBLIC_VAPID_PUBLIC_KEY"), vs = get(env, "VAPID_PRIVATE_KEY"), subject = get(env, "VAPID_SUBJECT");
  const L5 = "Avisos no navegador (VAPID)";
  if (!vp && !vs) add("Opcionais", L5, "off", "O botão de avisos no aparelho aparece como não configurado.", `Rode ${KEYS} e preencha as três variáveis VAPID.`);
  else if (!vp || !vs) add("Opcionais", L5, "fail", "Só uma das duas chaves foi preenchida.", `Rode ${KEYS} e copie as duas do mesmo par.`);
  else {
    const e = vapidError(vp, vs);
    if (e) add("Opcionais", L5, "fail", `Par inválido: ${e}.`, `Rode ${KEYS} e copie as duas chaves da mesma vez.`);
    else if (!subject || !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(subject) || PLACEHOLDER.test(subject)) add("Opcionais", L5, "fail", "VAPID_SUBJECT falta ou ainda é o de exemplo.", "Use mailto: e o seu e-mail de contato.");
    else add("Opcionais", L5, "ok", "Par de chaves conferido.");
  }

  // ----- Asaas -----
  const key = get(env, "ASAAS_API_KEY"), token = get(env, "ASAAS_WEBHOOK_TOKEN"), base = get(env, "ASAAS_BASE_URL") ?? "https://api-sandbox.asaas.com/v3";
  const L6 = "Cobrança (Asaas)";
  if (!key && !token) add("Opcionais", L6, "off", "Os planos aparecem, mas ninguém consegue contratar.", "Preencha ASAAS_API_KEY, ASAAS_BASE_URL e ASAAS_WEBHOOK_TOKEN.");
  else if (!key) add("Opcionais", L6, "fail", "Falta ASAAS_API_KEY.", "No Asaas, abra Integrações e gere a chave de API. No arquivo .env.local, escreva \\$ no lugar do primeiro $: sem a barra, o valor é lido como vazio.");
  else if (!token) add("Opcionais", L6, "fail", "Falta ASAAS_WEBHOOK_TOKEN: a cobrança fica desligada.", `Rode ${KEYS} e use o mesmo valor aqui e no webhook do Asaas.`);
  else {
    const live = key.startsWith("$aact_prod_"), test = key.startsWith("$aact_hmlg_"), h = url(base)?.hostname;
    if (!live && !test) add("Opcionais", L6, "fail", "ASAAS_API_KEY não começa com $aact_.", "Copie a chave inteira, com o $. No arquivo .env.local, escreva \\$ no lugar do primeiro $.");
    else if (!["https://api.asaas.com/v3", "https://api-sandbox.asaas.com/v3"].includes(base)) add("Opcionais", L6, "fail", "ASAAS_BASE_URL não é um endereço do Asaas.", "Use https://api-sandbox.asaas.com/v3 (testes) ou https://api.asaas.com/v3 (de verdade), sem barra no final.");
    else if (live !== (h === "api.asaas.com")) add("Opcionais", L6, "fail", live ? "A chave é de produção, mas o endereço é o de testes." : "A chave é de testes, mas o endereço é o de produção.", live ? "Use ASAAS_BASE_URL=https://api.asaas.com/v3" : "Use ASAAS_BASE_URL=https://api-sandbox.asaas.com/v3 ou troque a chave.");
    else if (live && !production) add("Opcionais", L6, "warn", "Chave de produção fora do modo de produção: qualquer teste cobra de verdade.", "Para testar, use a chave e o endereço do sandbox.");
    else if (test && production) add("Opcionais", L6, "warn", "Ambiente de testes (sandbox): nenhum pagamento é de verdade.", "Quando terminar os testes, troque a chave, o endereço e o webhook pelos de produção.");
    else add("Opcionais", L6, "ok", live ? "Produção: chave e endereço combinam." : "Testes (sandbox): chave e endereço combinam.");
    const weak = weakSecret(token) ?? (token.length > 255 ? "passa de 255 caracteres" : token === key ? "é igual à chave de API" : null);
    add("Opcionais", "Senha do webhook (ASAAS_WEBHOOK_TOKEN)", weak ? "fail" : "ok", weak ? `Não serve: ${weak}. O Asaas exige de 32 a 255 caracteres.` : "Definida e forte. Precisa ser igual à cadastrada no Asaas.", weak ? `Rode ${KEYS} e troque nos dois lugares.` : undefined);
  }

  // ----- IA -----
  const ai = get(env, "ANTHROPIC_API_KEY");
  if (!ai) add("Opcionais", "Assistente de sintomas (Anthropic)", "off", "O assistente aparece como ainda não disponível.", "Crie a chave em platform.claude.com e preencha ANTHROPIC_API_KEY.");
  else if (!ai.startsWith("sk-ant-")) add("Opcionais", "Assistente de sintomas (Anthropic)", "fail", "ANTHROPIC_API_KEY não parece uma chave da Anthropic.", "Copie de novo a chave, que começa com sk-ant-");
  else add("Opcionais", "Assistente de sintomas (Anthropic)", "ok", "Chave definida. O uso é cobrado pela Anthropic.");
  return items;
}

/** Confere o Supabase pela rede. Só lê. */
export async function checkRemote(env, { production = false, localMigrations, fetch: f = fetch } = {}) {
  /** @type {import("./checks.mjs").CheckItem[]} */
  const items = [];
  const add = (label, status, detail, fix) => { items.push({ group: "Banco no ar", label, status, detail, ...(fix ? { fix } : {}) }); };
  const base = get(env, "NEXT_PUBLIC_SUPABASE_URL")?.replace(/\/+$/, ""), pub = get(env, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), sec = get(env, "SUPABASE_SECRET_KEY");
  if (!base || !url(base) || !pub || !sec) { add("Supabase responde", "fail", "Não dá para conferir sem o endereço e as duas chaves.", "Corrija os itens do Supabase acima e rode de novo."); return items; }
  // Chaves antigas (JWT) vão também no Authorization; as novas, só no apikey.
  const call = (path, key, init = {}) => f(`${base}${path}`, { ...init, headers: { apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) });

  try {
    const r = await call("/auth/v1/settings", pub);
    if (r.status === 401 || r.status === 403) add("Supabase responde", "fail", "Respondeu, mas recusou a chave pública.", "Confira se o endereço e a chave pública são do mesmo projeto.");
    else if (!r.ok) add("Supabase responde", "fail", `Respondeu com erro ${r.status}.`, "Abra o painel do Supabase e veja se o projeto está pausado.");
    else {
      add("Supabase responde", "ok", "No ar, com a chave pública aceita.");
      const s = await r.json();
      if (s?.mailer_autoconfirm === true) add("Confirmação de e-mail", "fail", "Desligada: qualquer pessoa cria conta com o e-mail de outra.", "No Supabase, abra Authentication, Sign In / Providers, Email e ligue Confirm email.");
      else add("Confirmação de e-mail", "ok", "Ligada.");
    }
  } catch {
    add("Supabase responde", "fail", "Não respondeu.", "Confira o endereço e a internet. No plano grátis, o projeto pausa depois de uma semana sem uso: abra o painel e reative.");
    return items;
  }

  let status = null, missing = false;
  try {
    const r = await call("/rest/v1/rpc/setup_status", sec, { method: "POST", body: "{}" });
    if (r.ok) status = await r.json(); else if (r.status === 404) missing = true;
    else if (r.status === 401 || r.status === 403) { add("Chave secreta aceita", "fail", "O Supabase recusou a chave secreta.", "Confira se a chave secreta é do mesmo projeto."); return items; }
    else { add("Situação do banco", "fail", `O banco respondeu com erro ${r.status}.`, "Tente de novo em alguns minutos. Se continuar, avise quem cuida do código."); return items; }
  } catch { add("Chave secreta aceita", "fail", "O banco não respondeu.", "Tente de novo em alguns minutos."); return items; }
  if (missing || !status) { add("Banco atualizado", "fail", "Faltam atualizações no banco (migrations).", "Rode npx supabase db push --remote antes de publicar o app."); return items; }
  add("Chave secreta aceita", "ok", "O banco aceitou a chave secreta.");

  const applied = Array.isArray(status.migrations) ? status.migrations : null;
  const pending = applied ? (localMigrations ?? [REQUIRED_MIGRATION]).filter((v) => !applied.includes(v)) : [];
  if (!applied) add("Banco atualizado", "warn", "As funções desta versão existem, mas o histórico de atualizações não foi encontrado.", "Atualize sempre com npx supabase db push --remote.");
  else if (pending.length) add("Banco atualizado", "fail", `${pending.length === 1 ? "Falta 1 atualização" : `Faltam ${pending.length} atualizações`} no histórico do banco: ${pending.slice(0, 5).join(", ")}${pending.length > 5 ? "..." : ""}`, "Rode npx supabase db push --remote antes de publicar o app.");
  else add("Banco atualizado", "ok", "Todas as atualizações desta versão foram aplicadas.");

  const noRls = status.tables_without_rls ?? [];
  if (noRls.length) add("Proteção das tabelas (RLS)", "fail", `PERIGO: sem proteção em ${noRls.join(", ")}. Qualquer visitante pode ler.`, "Não publique. Avise quem cuida do código.");
  else add("Proteção das tabelas (RLS)", "ok", `Ligada nas ${status.tables} tabelas.`);

  const buckets = status.buckets ?? [], open = buckets.filter((b) => b.public).map((b) => b.id);
  const absent = ["vehicle-files", "listing-photos", "listing-verification", "workshop-files"].filter((id) => !buckets.some((b) => b.id === id));
  if (open.length) add("Arquivos privados", "fail", `PERIGO: a pasta ${open.join(", ")} está pública.`, "No Supabase, abra Storage, edite a pasta e desligue Public bucket.");
  else if (absent.length) add("Arquivos privados", "fail", `Falta a pasta ${absent.join(", ")}.`, "Rode npx supabase db push --remote.");
  else add("Arquivos privados", "ok", `${buckets.length} pastas, todas privadas.`);

  if (!status.super_admins) add("Super administrador", "fail", "Ninguém administra a plataforma ainda.", "Crie a sua conta no app e siga o passo do primeiro administrador em docs/PUBLICAR.md.");
  else if (!status.super_admins_mfa) add("Super administrador", "fail", "Existe, mas sem verificação em duas etapas. O painel /admin não abre sem ela.", "Entre no app, abra Configurações e ative a verificação em duas etapas.");
  else add("Super administrador", "ok", "Existe, com verificação em duas etapas.");

  if (get(env, "ASAAS_API_KEY") && !status.priced_plans) add("Preço dos planos", "warn", "Nenhum plano pago tem preço, então ninguém consegue contratar.", "Defina os preços em /admin/planos.");
  if (production && status.demo_data) add("Dados de demonstração", "fail", "Há dados de demonstração neste banco, com uma senha conhecida.", "Não use este banco em produção. Crie um projeto novo e não rode o seed.sql.");
  return items;
}
