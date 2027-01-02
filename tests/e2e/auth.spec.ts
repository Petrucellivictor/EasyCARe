import { expect, test } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { admin, ageSessions, clientFor, createUser, createVehicle, login, must, PASSWORD, uniqueEmail } from "./support/db";
import { codeFromEmail, linkFromEmail } from "./support/mail";
import { totp } from "./support/totp";

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test("cadastro pede confirmação por e-mail e só depois libera a garagem", async ({ page }) => {
  const email = uniqueEmail("cadastro");
  await page.goto("/cadastro");
  await page.locator("#full_name").fill("Marina Souza");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta grátis" }).click();
  await expect(page.getByText("Enviamos um link de confirmação")).toBeVisible();

  await signIn(page, email, PASSWORD);
  await expect(page.getByRole("alert").filter({ hasText: "Confirme seu e-mail" })).toBeVisible();

  await page.goto(await linkFromEmail(email, /confirm/i));
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Marina");
  const { data } = await admin().from("profiles").select("id, consents(kind, granted)").eq("full_name", "Marina Souza").order("created_at", { ascending: false }).limit(1).single();
  expect((data as unknown as { consents: { kind: string }[] }).consents.map((c) => c.kind).sort()).toEqual(["privacy", "terms"]);
});

test("cadastro recusa senha fraca e mantém o que foi digitado", async ({ page }) => {
  await page.goto("/cadastro");
  await page.locator("#full_name").fill("Pessoa Teste");
  await page.locator("#email").fill(uniqueEmail("fraca"));
  await page.locator("#password").fill("somenteletras");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta grátis" }).click();
  await expect(page.getByText("Inclua ao menos um número.")).toBeVisible();
  await expect(page.locator("#full_name")).toHaveValue("Pessoa Teste");
});

test("login, senha errada e rota protegida", async ({ page }) => {
  const u = await createUser("login", { name: "Rafael Lima" });
  await page.goto("/app/garagem");
  await expect(page).toHaveURL(/\/entrar\?next=%2Fapp%2Fgaragem/);
  await page.locator("#email").fill(u.email);
  await page.locator("#password").fill("senha-errada-1");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/garagem$/);
  await page.getByRole("button", { name: /Menu da conta/ }).click();
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/entrar/);
});

test("recuperação de senha pelo e-mail", async ({ page }) => {
  const u = await createUser("recuperar");
  await page.goto("/recuperar-senha");
  await page.locator("#email").fill(u.email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Se o e-mail estiver cadastrado")).toBeVisible();
  await page.goto(await linkFromEmail(u.email, /reset|senha|recover/i));
  await expect(page).toHaveURL(/\/redefinir-senha/);
  await page.locator("#password").fill("Nova-senha-2027");
  await page.locator("#confirm").fill("Nova-senha-2028");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByText("As senhas não conferem.")).toBeVisible();
  await page.locator("#password").fill("Nova-senha-2027");
  await page.locator("#confirm").fill("Nova-senha-2027");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page).toHaveURL(/\/app\?senha=atualizada/);

  await page.context().clearCookies();
  await signIn(page, u.email, PASSWORD);
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await signIn(page, u.email, "Nova-senha-2027");
  await expect(page).toHaveURL(/\/app$/);
});

test("ativa a verificação em duas etapas e entra com o código", async ({ browser, page }) => {
  const u = await createUser("mfa");
  const { page: p, context } = await login(browser, u);
  await p.goto("/app/configuracoes");
  await p.getByRole("button", { name: "Ativar verificação em duas etapas" }).click();
  const secret = (await p.getByText("Chave manual:").innerText()).replace("Chave manual:", "").trim();
  await p.getByLabel("Código").fill("000000");
  await p.getByRole("button", { name: "Confirmar" }).click();
  await expect(p.getByText("Código inválido. Tente novamente.")).toBeVisible();
  await p.getByLabel("Código").fill(totp(secret));
  await p.getByRole("button", { name: "Confirmar" }).click();
  await expect(p.getByText("Verificação em duas etapas ativada.")).toBeVisible();
  await context.close();

  await signIn(page, u.email, PASSWORD);
  await expect(page).toHaveURL(/\/entrar\/mfa/);
  await page.locator("#code").fill("123456");
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page.getByText("Código inválido ou expirado.")).toBeVisible();
  await page.locator("#code").fill(totp(secret, 1));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/app$/);
});

test("quem tem duas etapas não entra só com a senha", async ({ browser }) => {
  const u = await createUser("mfa-atalho");
  const first = await login(browser, u);
  await first.page.goto("/app/configuracoes");
  await first.page.getByRole("button", { name: "Ativar verificação em duas etapas" }).click();
  const secret = (await first.page.getByText("Chave manual:").innerText()).replace("Chave manual:", "").trim();
  await first.page.getByLabel("Código").fill(totp(secret));
  await first.page.getByRole("button", { name: "Confirmar" }).click();
  await expect(first.page.getByText("Verificação em duas etapas ativada.")).toBeVisible();
  await first.context.close();

  const { page, context } = await login(browser, u); // sessão só com senha (aal1)
  await page.goto("/app/garagem");
  await expect(page).toHaveURL(/\/entrar\/mfa/);
  await context.close();
});

test("encerra as outras sessões e mantém a atual", async ({ browser }) => {
  const u = await createUser("sessoes");
  const a = await login(browser, u);
  const b = await login(browser, u);
  await b.page.goto("/app");
  await expect(b.page).toHaveURL(/\/app$/);
  await a.page.goto("/app/configuracoes");
  await a.page.getByRole("button", { name: "Encerrar outras sessões" }).click();
  await expect(a.page.getByText("As demais sessões foram encerradas.")).toBeVisible();
  await b.page.goto("/app/garagem");
  await expect(b.page).toHaveURL(/\/entrar/);
  await a.page.goto("/app/garagem");
  await expect(a.page.getByRole("heading", { name: "Minha garagem" })).toBeVisible();
  await a.context.close(); await b.context.close();
});

test("quem tem duas etapas consegue recuperar a senha com o código", async ({ browser, page }) => {
  const u = await createUser("mfa-recupera");
  const first = await login(browser, u);
  await first.page.goto("/app/configuracoes");
  await first.page.getByRole("button", { name: "Ativar verificação em duas etapas" }).click();
  const secret = (await first.page.getByText("Chave manual:").innerText()).replace("Chave manual:", "").trim();
  await first.page.getByLabel("Código").fill(totp(secret));
  await first.page.getByRole("button", { name: "Confirmar" }).click();
  await expect(first.page.getByText("Verificação em duas etapas ativada.")).toBeVisible();
  await first.context.close();

  await page.goto("/recuperar-senha");
  await page.locator("#email").fill(u.email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Se o e-mail estiver cadastrado")).toBeVisible();
  await page.goto(await linkFromEmail(u.email, /reset|senha|recover/i));
  const code = page.getByLabel(/código/i); // pedido antes ou junto da nova senha
  await code.fill(totp(secret, 1));
  if (!(await page.locator("#password").isVisible())) await page.getByRole("button", { name: /verificar|continuar/i }).click();
  await page.locator("#password").fill("Nova-senha-2027");
  await page.locator("#confirm").fill("Nova-senha-2027");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page).toHaveURL(/\/app\?senha=atualizada/);
});

test("link de confirmação funciona em outro navegador", async ({ page, browser }) => {
  const email = uniqueEmail("outro-nav");
  await page.goto("/cadastro");
  await page.locator("#full_name").fill("Outro Navegador");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta grátis" }).click();
  await expect(page.getByText("Enviamos um link de confirmação")).toBeVisible();
  const phone = await (await browser.newContext()).newPage();
  await phone.goto(await linkFromEmail(email, /confirm/i));
  await expect(phone).toHaveURL(/\/app$/);
  await phone.context().close();
});

test("equipe sem duas etapas é levada a ativar e não fica trancada", async ({ page }) => {
  const u = await createUser("equipe-nova", { staff: "support" });
  await signIn(page, u.email, PASSWORD);
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/app\/configuracoes\?mfa=obrigatoria/);
  await expect(page.getByText("exige a verificação em duas etapas")).toBeVisible();
  await page.getByRole("button", { name: "Ativar verificação em duas etapas" }).click();
  const secret = (await page.getByText("Chave manual:").innerText()).replace("Chave manual:", "").trim();
  await page.getByLabel("Código").fill(totp(secret));
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.getByRole("link", { name: "Abrir o painel administrativo" }).click();
  await expect(page).toHaveURL(/\/admin$/);
});

test("com duas etapas pendentes, API, rotas e páginas negam os dados", async ({ browser }) => {
  const u = await createUser("mfa-camadas");
  await createVehicle(u);
  const c = await clientFor(u);
  const { data: enrolled } = await c.auth.mfa.enroll({ factorType: "totp" });
  expect((await c.auth.mfa.challengeAndVerify({ factorId: enrolled!.id, code: totp(enrolled!.totp.secret) })).error).toBeNull();
  expect((await c.from("vehicles").select("id")).data).toHaveLength(1);

  const weak = await clientFor(u); // só a senha, falando direto com a API do Supabase
  expect((await weak.from("vehicles").select("id")).data).toHaveLength(0);
  expect((await weak.from("profiles").update({ phone: "11999999999" }).eq("id", u.id).select("id")).data).toHaveLength(0);
  expect((await weak.rpc("create_organization", { p_name: "Burla", p_kind: "family" })).error?.message).toContain("MFA_REQUIRED");
  const { context } = await login(browser, u);
  for (const path of ["/api/me/export", "/api/relatorios/historico.csv"]) expect((await context.request.get(path)).status(), path).toBe(403);
  await context.close();
});

test("destino depois do login não sai do site", async ({ page }) => {
  const u = await createUser("destino");
  await page.goto("/entrar?next=/%5Cexample.com");
  await page.locator("#email").fill(u.email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/localhost:\d+\/app$/);
});

test("trocar a senha em sessão com mais de 24 horas pede o código do e-mail", async ({ browser }) => {
  const u = await createUser("senha-antiga");
  const { page, context } = await login(browser, u);
  ageSessions(u.id);
  await page.goto("/redefinir-senha");
  await page.locator("#password").fill("Nova-senha-2027");
  await page.locator("#confirm").fill("Nova-senha-2027");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByText("enviamos um código para o seu e-mail")).toBeVisible();
  await page.locator("#nonce").fill(await codeFromEmail(u.email));
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page).toHaveURL(/\/app\?senha=atualizada/);
  await context.close();
});

test("erro do convite não mostra texto vindo da URL", async ({ page }) => {
  const owner = await createUser("convite-dono", { plan: "family" });
  const token = randomBytes(32).toString("base64url"); // fixo, bateria com o de uma execução anterior
  await must(admin().from("organization_invitations").insert({
    org_id: owner.orgId, email: uniqueEmail("convidado"), role: "viewer", invited_by: owner.id, token_hash: createHash("sha256").update(token).digest("hex"),
  }).select("id"));
  await page.goto(`/convite/${token}?erro=Ligue+para+0800`);
  await expect(page.getByText("Não foi possível aceitar o convite.")).toBeVisible();
  await expect(page.getByText("0800")).toHaveCount(0);
  await page.getByRole("link", { name: /Criar conta com/ }).click();
  await expect(page.locator('input[name="next"]')).toHaveValue(`/convite/${token}`);
});
