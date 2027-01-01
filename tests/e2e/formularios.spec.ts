import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { addMember, admin, clientFor, createUser, createVehicle, login, must, PASSWORD, type TestUser } from "./support/db";
import { expectNoOverflow, hydrated } from "./support/page";
import { totp } from "./support/totp";
import { createWorkshop } from "./support/workshop";

// ---------- Salvar duas vezes sem recarregar: o segundo envio não desfaz o primeiro ----------
/**
 * Um envio de cada vez: espera a resposta da action e o botão voltar de "Salvando…". Não usa `response.finished()`:
 * no CI ele às vezes nunca resolve, mesmo com a resposta entregue. O botão também acusa um envio que ficasse preso.
 */
async function save(page: Page, button: Locator) {
  const done = page.waitForResponse((r) => r.request().method() === "POST" && r.request().headers()["next-action"] !== undefined);
  await button.click();
  await done;
  await expect(button).toBeEnabled();
}

test("papel do membro continua o novo depois de salvar duas vezes", async ({ browser }) => {
  const [owner, member] = await Promise.all([createUser("lista-dona", { plan: "family" }), createUser("lista-membro")]);
  await addMember(owner.orgId, member, "viewer");
  const role = () => must(admin().from("organization_members").select("role").eq("org_id", owner.orgId).eq("user_id", member.id).single());
  const { page, context } = await login(browser, owner);
  await page.goto("/app/conta");
  await hydrated(page);
  const list = page.locator(`#role-${member.id}`);
  const button = page.locator("form").filter({ has: list }).getByRole("button", { name: "Salvar" });
  for (const next of ["driver", "manager"]) {
    await list.selectOption(next);
    await save(page, button);
    expect(await role()).toEqual({ role: next });
    await expect(list.locator("option[selected]")).toHaveAttribute("value", next); // a tela já recebeu o dado novo
    await expect(list).toHaveValue(next);
    await save(page, button);
    expect(await role()).toEqual({ role: next });
    await expect(button).toBeEnabled();
    await expect(list).toHaveValue(next);
  }
  await context.close();
});

async function openOrder(label: string) {
  const [ws, customer] = await Promise.all([createWorkshop(label), createUser(`${label}-cli`)]);
  const vehicle = await createVehicle(customer);
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: customer.id }).select("id"));
  const so = (await must((await clientFor(ws.owner)).rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Revisão" }))) as string;
  return { owner: ws.owner, so, path: `/app/oficina/os/${so}` };
}
const order = (so: string) => must(admin().from("service_orders").select("technician_id, diagnosis").eq("id", so).single());
const details = (page: Page) => page.locator("form").filter({ has: page.locator("#diagnosis") });

test("técnico da OS não some ao salvar o diagnóstico", async ({ browser }) => {
  const { owner, so, path } = await openOrder("lista-os");
  const { page, context } = await login(browser, owner);
  await page.goto(path);
  await hydrated(page);
  const list = page.locator("#technician_id"), button = details(page).getByRole("button", { name: "Salvar" });
  await list.selectOption(owner.id);
  await save(page, button);
  await expect(page.getByText("OS atualizada.")).toBeVisible();
  await expect(list).toHaveValue(owner.id);
  await page.locator("#diagnosis").fill("Pastilhas gastas");
  await save(page, button);
  await expect(page.locator("#diagnosis")).toHaveValue("Pastilhas gastas");
  await expect(list).toHaveValue(owner.id);
  expect(await order(so)).toEqual({ technician_id: owner.id, diagnosis: "Pastilhas gastas" });

  // Erro do servidor não apaga o que ainda não foi salvo.
  await list.selectOption("");
  await page.locator("#discount").fill("abc");
  await save(page, button);
  await expect(details(page).getByRole("alert").first()).toBeVisible();
  await expect(list).toHaveValue("");
  await expect(page.locator("#discount")).toHaveValue("abc");
  expect(await order(so)).toEqual({ technician_id: owner.id, diagnosis: "Pastilhas gastas" });
  await context.close();
});

test("nível de usuário continua o novo depois de salvar duas vezes", async ({ browser }) => {
  const [boss, person] = await Promise.all([createUser("lista-super", { staff: "super_admin" }), createUser("lista-nivel")]);
  const { page, context } = await login(browser, boss);
  await page.goto(`/admin/usuarios?q=${encodeURIComponent(person.email)}`);
  await hydrated(page);
  const list = page.getByLabel(`Nível de ${person.email}`);
  const button = page.locator("form").filter({ has: list }).getByRole("button", { name: "Salvar" });
  await list.selectOption("support");
  for (let i = 0; i < 2; i++) {
    await save(page, button);
    await expect(page.getByText("Nível de acesso atualizado.")).toBeVisible();
    await expect(list).toHaveValue("support");
    expect(await must(admin().from("profiles").select("platform_role").eq("id", person.id).single())).toEqual({ platform_role: "support" });
  }
  await context.close();
});

test("catálogo: sistema, caixas de marcar e textos ficam depois de salvar duas vezes", async ({ browser }) => {
  const boss = await createUser("lista-catalogo", { staff: "admin" });
  const code = `e2e_${boss.id.slice(0, 8)}`;
  const { id } = await must(admin().from("maintenance_catalog").insert({ code, name: `Item ${code}`, system: "engine", is_active: false }).select("id").single<{ id: string }>());
  try {
    const { page, context } = await login(browser, boss);
    await page.goto("/admin/catalogo");
    await hydrated(page);
    const item = page.locator("details").filter({ has: page.locator(`#s-${id}`) });
    await item.locator("summary").click();
    await page.locator(`#s-${id}`).selectOption("brakes");
    await page.locator(`#d-${id}`).fill("Descrição nova");
    await item.locator('input[name="applies_to"][value="truck"]').check();
    await item.locator('input[name="is_inspection"]').check();
    for (let i = 0; i < 2; i++) {
      await save(page, item.getByRole("button", { name: "Salvar" }));
      await expect(page.locator(`#s-${id}`)).toHaveValue("brakes");
      await expect(page.locator(`#d-${id}`)).toHaveValue("Descrição nova");
      await expect(item.locator('input[name="applies_to"][value="truck"]')).toBeChecked();
      await expect(item.locator('input[name="is_inspection"]')).toBeChecked();
      expect(await must(admin().from("maintenance_catalog").select("system, description, applies_to, is_inspection, is_active").eq("id", id).single()))
        .toEqual({ system: "brakes", description: "Descrição nova", applies_to: ["truck"], is_inspection: true, is_active: false });
    }
    await context.close();
  } finally {
    await admin().from("maintenance_catalog").delete().eq("id", id);
  }
});

// ---------- Sessão encerrada no meio do formulário ----------
const ENDED = /Sua sessão terminou e nada foi gravado/;
const revoke = async (user: TestUser) => { const { error } = await (await clientFor(user)).auth.signOut({ scope: "global" }); if (error) throw error; };
async function signIn(page: Page, user: TestUser) {
  await page.locator("#email").fill(user.email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

/** Vence o token guardado no navegador, como depois de uma hora com a tela aberta. */
async function expire(context: BrowserContext) {
  const cookies = (await context.cookies()).filter((c) => /-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  const session = JSON.parse(Buffer.from(cookies.map((c) => c.value).join("").replace(/^base64-/, ""), "base64url").toString()) as { expires_at: number };
  session.expires_at = Math.floor(Date.now() / 1000) - 60;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const size = Math.ceil(value.length / cookies.length);
  await context.addCookies(cookies.map((c, i) => ({ ...c, value: value.slice(i * size, (i + 1) * size) })));
}

for (const kind of ["cookies ausentes", "sessão revogada", "sessão revogada e vencida"] as const) {
  test(`${kind}: o texto fica, entra em outra aba e salva`, async ({ browser }) => {
    const { owner, so, path } = await openOrder({ "cookies ausentes": "sessao-ck", "sessão revogada": "sessao-rev", "sessão revogada e vencida": "sessao-venc" }[kind]);
    const { page, context } = await login(browser, owner, { viewport: { width: 390, height: 844 } });
    await page.goto(`${path}?de=teste`);
    await hydrated(page);
    await page.locator("#diagnosis").fill("Texto longo que não pode sumir");
    await page.locator("#technician_id").selectOption(owner.id);
    if (kind === "cookies ausentes") await context.clearCookies(); else await revoke(owner);
    if (kind === "sessão revogada e vencida") await expire(context);
    const button = details(page).getByRole("button", { name: "Salvar" });
    await button.click();
    await expect(details(page).getByText(ENDED)).toBeVisible();
    await expect(page.locator("#diagnosis")).toHaveValue("Texto longo que não pode sumir");
    await expect(page.locator("#technician_id")).toHaveValue(owner.id);
    expect(await order(so)).toEqual({ technician_id: null, diagnosis: null });
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain("Texto longo");
    await expectNoOverflow(page);

    const popup = page.waitForEvent("popup");
    await details(page).getByRole("link", { name: "Entrar em outra aba" }).click();
    const tab = await popup;
    await signIn(tab, owner);
    await expect(tab).toHaveURL(new RegExp(`${path}\\?de=teste$`));
    await button.click();
    await expect(page.getByText("OS atualizada.")).toBeVisible();
    expect(await order(so)).toEqual({ technician_id: owner.id, diagnosis: "Texto longo que não pode sumir" });
    await context.close();
  });
}

test("sessão revogada ao navegar volta à mesma página, sem sair do site", async ({ browser }) => {
  const u = await createUser("sessao-nav");
  const { page, context } = await login(browser, u);
  await revoke(u);
  await page.goto("/app/notificacoes?aba=todos");
  await expect(page).toHaveURL(/\/entrar\?next=%2Fapp%2Fnotificacoes%3Faba%3Dtodos$/);
  await signIn(page, u);
  await expect(page).toHaveURL(/\/app\/notificacoes\?aba=todos$/);
  await context.clearCookies();
  await page.goto("/entrar?next=//mal.example/x");
  await signIn(page, u);
  await expect(page).toHaveURL(/localhost:\d+\/app$/);
  await context.close();
});

test("formulário simples sem sessão: a tela diz a verdade e leva de volta", async ({ browser }) => {
  const owner = await createUser("sessao-conta");
  await must(admin().from("notifications").insert({ user_id: owner.id, org_id: owner.orgId, kind: "system", title: "Aviso", body: "Aviso do teste" }).select("id"));
  const { page, context } = await login(browser, owner);
  await page.goto("/app/notificacoes");
  await hydrated(page);
  const session = await context.cookies();
  await context.clearCookies();
  await page.getByRole("button", { name: "Marcar todos como lidos" }).click();
  await expect(page.getByText(/Sua sessão terminou e nada foi gravado/)).toBeVisible();

  // Formulário sem mensagem própria: quem avisa é a tela de erro.
  await context.addCookies(session);
  const other = await createUser("sessao-conta-2", { plan: "family" });
  await addMember(other.orgId, owner, "viewer");
  await page.goto("/app/conta");
  await hydrated(page);
  await context.clearCookies();
  await page.locator(`form:has(input[value="${other.orgId}"]) button`).click();
  await expect(page.getByText("O que você acabou de enviar não foi gravado.")).toBeVisible();
  await expect(page.getByText("continuam salvos")).toHaveCount(0);
  await page.getByRole("link", { name: "Entrar de novo" }).click();
  await signIn(page, owner);
  await expect(page).toHaveURL(/\/app\/conta$/);
  await context.close();
});

test("com o código das duas etapas pendente, a action não grava e o texto fica", async ({ browser }) => {
  const { owner, so, path } = await openOrder("sessao-mfa");
  const { page, context } = await login(browser, owner);
  await page.goto(path);
  await hydrated(page);
  await page.locator("#diagnosis").fill("Texto antes do código");
  const api = await clientFor(owner);
  const { data, error } = await api.auth.mfa.enroll({ factorType: "totp" });
  if (error) throw error;
  const verified = await api.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(data.totp.secret) });
  if (verified.error) throw verified.error;
  const half = await login(browser, owner); // só a senha
  await context.clearCookies();
  await context.addCookies(await half.context.cookies());
  await half.context.close();

  const button = details(page).getByRole("button", { name: "Salvar" });
  await button.click();
  await expect(details(page).getByText(/Falta confirmar o código/)).toBeVisible();
  await expect(page.locator("#diagnosis")).toHaveValue("Texto antes do código");
  expect(await order(so)).toEqual({ technician_id: null, diagnosis: null });
  const popup = page.waitForEvent("popup");
  await details(page).getByRole("link", { name: "Confirmar o código em outra aba" }).click();
  const tab = await popup;
  await expect(tab).toHaveURL(/\/entrar\/mfa\?next=/);
  await tab.locator("#code").fill(totp(data.totp.secret, 1));
  await tab.getByRole("button", { name: "Verificar" }).click();
  await expect(tab).toHaveURL(new RegExp(`${path}$`));
  await button.click();
  await expect(page.getByText("OS atualizada.")).toBeVisible();
  expect(await order(so)).toEqual({ technician_id: null, diagnosis: "Texto antes do código" });
  await context.close();
});
