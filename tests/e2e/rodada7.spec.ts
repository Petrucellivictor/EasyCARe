import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { addMember, admin, catalogId, clientFor, createUser, createVehicle, day, login, must, type TestUser } from "./support/db";
import { required } from "./support/env";
import { expectNoOverflow, hydrated, openOk } from "./support/page";
import { totp } from "./support/totp";
import { createWorkshop } from "./support/workshop";

const PHONE = { viewport: { width: 390, height: 844 } };
const DESK = { viewport: { width: 1280, height: 900 } };

/** Focado e dentro da área livre: abaixo do cabeçalho de 64 px e acima da barra de atalhos do celular. */
async function expectFocusedInView(page: Page, target: Locator) {
  await expect(target).toBeFocused();
  const box = (await target.boundingBox())!;
  const phone = page.viewportSize()!.width < 1024;
  expect(box.y).toBeGreaterThanOrEqual(phone ? 64 : 0);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height - (phone ? 72 : 0));
}

async function expectTarget44(target: Locator) {
  // Com nova tentativa: a janela entra com uma animação de escala. Sem placa de vídeo, a cena 3D segura a medição por segundos: vale o limite geral.
  await expect(async () => {
    const box = (await target.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }).toPass({ timeout: 10_000 });
}

async function kmOnlyPlan(u: TestUser, vehicle: string, left: number) {
  const oil = await catalogId("engine_oil");
  await must(admin().from("maintenance_intervals").insert({ vehicle_id: vehicle, catalog_id: oil, km_interval: 5000, source_type: "user_defined", confidence: "medium", is_active: true, created_by: u.id }).select("id"));
  await must((await clientFor(u)).rpc("record_maintenance", { p_vehicle: vehicle, p_title: "Óleo", p_performed_at: day(-1), p_km: 40000 - 5000 + left, p_performer: "self", p_catalog_ids: [oil] }));
}

async function recompute(browser: Browser, u: TestUser, vehicle: string) {
  // Salvar o veículo pela tela recalcula o plano, como no uso real.
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${vehicle}/editar`);
  await hydrated(page);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${vehicle}$`));
  await context.close();
}

test("plano só por km sem média semanal: mostra o km restante e pede a média, sem data", async ({ browser }) => {
  const [u, guest] = await Promise.all([createUser("so-km", { plan: "family" }), createUser("so-km-leitura")]);
  await addMember(u.orgId, guest, "viewer");
  const id = await createVehicle(u, { weekly_km_avg: null });
  await kmOnlyPlan(u, id, 500);
  await recompute(browser, u, id);
  for (const size of [PHONE, DESK]) {
    const { page, context } = await login(browser, u, size);
    await openOk(page, "/app");
    await expect(page.getByText(/Configure o plano|Falta configurar/)).toHaveCount(0);
    await expect(page.getByText(/óleo.* em 500 km/i).first()).toBeVisible();
    await expect(page.getByText("não há data prevista")).toBeVisible();
    await expectTarget44(page.getByRole("link", { name: /Informar a média semanal/ }));
    await expectNoOverflow(page);
    await openOk(page, "/app/garagem");
    await expect(page.getByRole("link", { name: /óleo.* em 500 km.*Informe a média semanal/i })).toHaveAttribute("href", `/app/veiculos/${id}/editar#weekly_km_avg`);
    await expectNoOverflow(page);
    await openOk(page, "/app/manutencoes?filtro=todas");
    await expect(page.getByRole("link", { name: /óleo.* em 500 km/i })).toBeVisible();
    await expectTarget44(page.getByRole("link", { name: "Informar a média semanal" }));
    await expect(page.locator("main")).not.toContainText(/\d{2}\/\d{2}\/\d{4}/);
    await expectNoOverflow(page);
    await context.close();
  }
  // Quem só consulta vê o km restante, sem convite para editar.
  const g = await login(browser, guest, PHONE);
  await g.context.addCookies([{ name: "ec_org", value: u.orgId, url: required("NEXT_PUBLIC_APP_URL") }]);
  await openOk(g.page, "/app/manutencoes?filtro=todas");
  await expect(g.page.getByText("Sem data prevista")).toBeVisible();
  await expect(g.page.getByRole("link", { name: /média semanal/ })).toHaveCount(0);
  await g.context.close();
  // Informada a média, a data aparece.
  const { page, context } = await login(browser, u, PHONE);
  await page.goto("/app/manutencoes?filtro=todas");
  await page.getByRole("link", { name: "Informar a média semanal" }).click();
  await hydrated(page);
  await page.locator("#weekly_km_avg").fill("350");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${id}$`));
  await openOk(page, "/app/manutencoes?filtro=todas");
  await expect(page.getByRole("listitem").filter({ hasText: /em \d+ dias ou em 500 km.*Previsão \d{2}\/\d{2}\/\d{4}/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Informar a média semanal" })).toHaveCount(0);
  await context.close();
});

for (const size of [PHONE, DESK]) {
  const width = size.viewport.width;
  test(`erro no formulário leva ao primeiro campo, visível (${width} px)`, async ({ browser }) => {
    const [u, ws] = await Promise.all([createUser(`foco-${width}`), createWorkshop(`foco-${width}`)]);
    const id = await createVehicle(u);
    const { page, context } = await login(browser, u, size);

    // Cadastro: validação do navegador e recusa do servidor.
    await page.goto("/app/veiculos/novo");
    await hydrated(page);
    await page.getByRole("button", { name: /Cadastrar|Salvar/ }).last().click();
    await expectFocusedInView(page, page.locator("#make_name"));
    await page.locator("#make_name").fill("Fiat");
    await page.locator("#model_name").fill("Uno");
    await page.locator("#current_km").fill("1000");
    await page.locator("#plate").fill("12");
    await page.locator("#weekly_km_avg").fill("abc");
    await page.getByRole("button", { name: /Cadastrar|Salvar/ }).last().click();
    await expectFocusedInView(page, page.locator("#plate"));

    // Registro: o campo certo entre vários.
    await page.goto(`/app/veiculos/${id}/registrar`);
    await hydrated(page);
    await page.locator("#title").fill("Revisão");
    await page.locator("#km").fill("quarenta");
    await page.locator("#labor_cost").fill("abc");
    await page.getByRole("button", { name: "Registrar manutenção" }).click();
    await expectFocusedInView(page, page.locator("#km"));

    // Agendamento sem horário.
    await page.goto(`/app/oficinas/${ws.id}`);
    await hydrated(page);
    await expect(page.getByText("Buscando horários…")).toHaveCount(0);
    await page.getByRole("button", { name: "Enviar pedido" }).click();
    await expect(page.getByText("Escolha o dia e o horário.")).toBeVisible();
    const time = page.getByRole("group", { name: "Escolha o horário" }).getByRole("button").first();
    await expectFocusedInView(page, time);
    await time.click();
    await expect(page.getByText("Escolha o dia e o horário.")).toHaveCount(0);
    await context.close();
  });
}

test("erro sem campo leva à mensagem, e não tira o foco de quem já foi para outro campo", async ({ browser }) => {
  const u = await createUser("foco-msg");
  const { page, context } = await login(browser, u, PHONE);
  await page.goto("/app/veiculos/novo");
  await hydrated(page);
  const fill = async () => {
    await page.locator("#make_name").fill("Fiat");
    await page.locator("#model_name").fill("Uno");
    await page.locator("#current_km").fill("1000");
    await page.locator("#plate").fill("12");
  };
  await fill();
  // Resposta lenta: a pessoa segue para outro campo antes de ela chegar.
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  await page.route("**/app/veiculos/novo", async (route) => { if (route.request().method() === "POST") await gate; await route.continue(); });
  await page.getByRole("button", { name: /Cadastrar|Salvar/ }).last().click();
  await page.getByText("Mais detalhes (opcional)").click();
  await page.locator("#notes").focus();
  const y = await page.evaluate(() => window.scrollY);
  release();
  await expect(page.locator("#plate")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#notes")).toBeFocused();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThan(60);
  await context.close();

  const anon = await browser.newPage(PHONE);
  await anon.goto("/entrar");
  await hydrated(anon);
  await anon.locator("input[type=email]").fill(u.email);
  await anon.locator("input[type=password]").fill("senha-errada-1");
  await anon.locator("form button[type=submit]").click();
  await expect(anon.locator("form [role=alert]")).toBeFocused();
  await anon.close();
});

test("cancelar e revogar pedem confirmação: um toque não altera o banco", async ({ browser }) => {
  const [u, ws] = await Promise.all([createUser("dois-passos"), createWorkshop("dois-passos")]);
  const vehicle = await createVehicle(u);
  const api = await clientFor(u);
  const at = new Date(Date.now() + 3 * 86_400_000); at.setUTCMinutes(0, 0, 0);
  const appt = await must(api.from("appointments").insert({ vehicle_id: vehicle, org_id: u.orgId, workshop_id: ws.id, requested_by: u.id, requested_start: at.toISOString() }).select("id").single<{ id: string }>());
  const grant = await must(api.from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: u.id }).select("id").single<{ id: string }>());
  const status = async () => (await must(admin().from("appointments").select("status").eq("id", appt.id).single<{ status: string }>())).status;
  const revoked = async () => (await must(admin().from("vehicle_access_grants").select("revoked_at").eq("id", grant.id).single<{ revoked_at: string | null }>())).revoked_at;
  const { page, context } = await login(browser, u, PHONE);
  page.on("dialog", () => { throw new Error("Não usar window.confirm."); });
  await openOk(page, "/app/agendamentos");
  await hydrated(page);
  const cancel = page.getByRole("button", { name: "Cancelar", exact: true });
  await expectTarget44(cancel);
  const back = page.getByRole("button", { name: "Voltar" });
  const confirm = page.getByRole("button", { name: "Cancelar agendamento" });
  await cancel.dblclick(); // toque duplo também não confirma
  await expect(confirm).toBeVisible();
  await back.click();
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(back).toBeFocused();
  await expectTarget44(back);
  await expectTarget44(confirm);
  await expectNoOverflow(page);
  await page.keyboard.press("Escape");
  await expect(cancel).toBeFocused();
  await page.waitForTimeout(500);
  expect(await status()).toBe("requested");
  await cancel.click();
  await confirm.click();
  await expect.poll(status).toBe("canceled");
  await page.getByRole("button", { name: "Revogar", exact: true }).click();
  await expect(page.getByText(/deixa de ver este veículo/)).toBeVisible();
  expect(await revoked()).toBeNull();
  await page.getByRole("button", { name: "Revogar acesso" }).click();
  await expect(page.getByText("Nenhuma autorização ativa.")).toBeVisible();
  expect(await revoked()).not.toBeNull();
  await context.close();
});

test("conta: remover pessoa, cancelar convite e sair pedem confirmação", async ({ browser }) => {
  const [boss, a, b] = await Promise.all([createUser("conta-2p", { plan: "fleet" }), createUser("conta-2p-a", { name: "Ana Souza" }), createUser("conta-2p-b", { name: "Bia Lima" })]);
  await addMember(boss.orgId, a, "driver");
  await addMember(boss.orgId, b, "driver");
  await must(admin().from("organization_invitations").insert({ org_id: boss.orgId, email: "convidado@example.com", role: "viewer", token_hash: `e2e-${boss.id}`.padEnd(64, "0"), invited_by: boss.id }).select("id"));
  const members = async () => (await must(admin().from("organization_members").select("user_id").eq("org_id", boss.orgId))).length;
  const invites = async () => (await must(admin().from("organization_invitations").select("id").eq("org_id", boss.orgId))).length;
  const { page, context } = await login(browser, boss, PHONE);
  await openOk(page, "/app/conta");
  await hydrated(page);
  await page.getByRole("button", { name: "Remover Ana Souza" }).click();
  await expect(page.getByText("Ana Souza perde o acesso agora.")).toBeVisible();
  await expectNoOverflow(page);
  expect(await members()).toBe(3);
  await page.getByRole("button", { name: "Remover pessoa" }).click();
  await expect.poll(members).toBe(2);
  await expect(page.getByRole("button", { name: "Remover pessoa" })).toHaveCount(0); // a lista terminou de atualizar
  // Toque duplo: o segundo cai no botão de confirmar assim que ele aparece.
  await page.getByRole("button", { name: "Cancelar convite" }).evaluate(async (opener: HTMLButtonElement) => {
    opener.click();
    const find = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Cancelar este convite");
    while (!find()) await new Promise(requestAnimationFrame);
    find()?.click();
  });
  await expect(page.getByRole("button", { name: "Cancelar este convite" })).toBeEnabled();
  expect(await invites()).toBe(1);
  await page.getByRole("button", { name: "Cancelar este convite" }).click();
  await expect.poll(invites).toBe(0);
  await context.close();

  const m = await login(browser, b, PHONE);
  await m.context.addCookies([{ name: "ec_org", value: boss.orgId, url: required("NEXT_PUBLIC_APP_URL") }]);
  await openOk(m.page, "/app/conta");
  await hydrated(m.page);
  await m.page.getByRole("button", { name: /^Sair de / }).click();
  await expect(m.page.getByText(/Para voltar, só com outro convite/)).toBeVisible();
  expect(await members()).toBe(2);
  await m.page.getByRole("button", { name: "Sair da conta" }).click();
  await expect.poll(members).toBe(1);
  await expect(m.page).toHaveURL(/\/app$/);
  await m.context.close();
});

test("oficina: falta do cliente e foto excluída pedem confirmação", async ({ browser }) => {
  const [u, ws] = await Promise.all([createUser("falta-cli"), createWorkshop("falta")]);
  const vehicle = await createVehicle(u);
  const at = new Date(Date.now() + 3 * 86_400_000); at.setUTCMinutes(0, 0, 0);
  const appt = await must((await clientFor(u)).from("appointments").insert({ vehicle_id: vehicle, org_id: u.orgId, workshop_id: ws.id, requested_by: u.id, requested_start: at.toISOString() }).select("id").single<{ id: string }>());
  await must((await clientFor(ws.owner)).from("appointments").update({ status: "confirmed", confirmed_start: at.toISOString() }).eq("id", appt.id).select("id"));
  await must(admin().from("workshop_photos").insert({ workshop_id: ws.id, path: `gallery/${ws.id}/${crypto.randomUUID()}.png`, created_by: ws.owner.id }).select("id"));
  const status = async () => (await must(admin().from("appointments").select("status").eq("id", appt.id).single<{ status: string }>())).status;
  const photos = async () => (await must(admin().from("workshop_photos").select("id").eq("workshop_id", ws.id))).length;
  const { page, context } = await login(browser, ws.owner, PHONE);
  await openOk(page, "/app/oficina/agenda");
  await hydrated(page);
  await page.getByRole("button", { name: "Não compareceu" }).click();
  await expect(page.getByRole("button", { name: "Voltar" })).toBeFocused();
  expect(await status()).toBe("confirmed");
  await page.getByRole("button", { name: "Registrar falta" }).click();
  await expect.poll(status).toBe("no_show");
  await openOk(page, "/app/oficina/perfil");
  await hydrated(page);
  await page.getByRole("button", { name: "Excluir foto 1" }).click();
  await expectNoOverflow(page);
  expect(await photos()).toBe(1);
  await page.getByRole("button", { name: "Excluir foto", exact: true }).click();
  await expect.poll(photos).toBe(0);
  await context.close();
});

test("busca e menu: Tab circula, Esc fecha e o foco volta ao botão", async ({ browser }) => {
  const u = await createUser("teclado");
  const inside = (page: Page) => page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")));
  for (const size of [PHONE, DESK]) {
    const { page, context } = await login(browser, u, size);
    await openOk(page, "/app");
    await hydrated(page);
    const phone = size === PHONE;
    const opener = phone ? page.getByRole("button", { name: "Buscar", exact: true }) : page.getByRole("button", { name: /Buscar placa/ });
    await opener.click();
    const input = page.getByRole("combobox", { name: "Buscar" });
    await expect(input).toBeFocused();
    await expectTarget44(page.getByRole("button", { name: "Fechar busca" }));
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Fechar busca" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "Fechar busca" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(opener).toBeFocused();
    if (phone) {
      const more = page.getByRole("button", { name: "Mais" });
      await more.click();
      const close = page.getByRole("button", { name: "Fechar menu" });
      await expect(close).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByRole("dialog").getByRole("button", { name: "Sair" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      for (let i = 0; i < 30; i++) { await page.keyboard.press("Tab"); expect(await inside(page)).toBe(true); }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(more).toBeFocused();
    } else {
      await page.keyboard.press("Control+k");
      await expect(input).toBeFocused();
      await page.keyboard.press("Control+k");
      await expect(opener).toBeFocused();
    }
    await context.close();
  }
});

test("tipo de veículo mostra o contorno de foco no teclado", async ({ browser }) => {
  const u = await createUser("contorno");
  const { page, context } = await login(browser, u, PHONE);
  await page.goto("/app/veiculos/novo");
  await hydrated(page);
  await page.getByRole("radio", { name: "Carro" }).focus();
  await page.keyboard.press("ArrowRight");
  const moto = page.locator("label").filter({ has: page.locator("input[value=motorcycle]") });
  await expect(moto.locator("input")).toBeChecked();
  expect(await moto.evaluate((el) => { const s = getComputedStyle(el); return [s.outlineStyle, s.outlineWidth]; })).toEqual(["solid", "2px"]);
  await context.close();
});

test("viagem medida e autenticador só saem depois da confirmação", async ({ browser }) => {
  const u = await createUser("descartar");
  const id = await createVehicle(u);
  const key = `ec-viagem:${u.id}:${id}`;
  const { page, context } = await login(browser, u, PHONE);
  await page.goto(`/app/veiculos/${id}/viagem`);
  await page.evaluate(([k]) => localStorage.setItem(k, JSON.stringify({ key: crypto.randomUUID(), startedAt: Date.now() - 600_000, endedAt: Date.now(), meters: 12_000 })), [key]);
  await hydrated(page);
  await page.getByLabel("Autorizo o uso da localização").check();
  await page.getByRole("button", { name: "Autorizar" }).click();
  await page.getByRole("button", { name: "Descartar", exact: true }).click();
  const saved = () => page.evaluate(([k]) => localStorage.getItem(k), [key]);
  expect(await saved()).not.toBeNull();
  await page.getByRole("button", { name: "Descartar viagem" }).click();
  await expect.poll(saved).toBeNull();

  const factors = async () => (await admin().auth.admin.mfa.listFactors({ userId: u.id })).data!.factors.filter((f) => f.status === "verified").length;
  await page.goto("/app/configuracoes");
  await page.getByRole("button", { name: "Ativar verificação em duas etapas" }).click();
  const secret = /Chave manual: (\S+)/.exec(await page.getByText("Chave manual:").innerText())![1];
  await page.getByLabel("Código", { exact: true }).fill(totp(secret));
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page.getByRole("button", { name: "Remover", exact: true }).click();
  await expectNoOverflow(page);
  expect(await factors()).toBe(1);
  await page.getByRole("button", { name: "Remover autenticador" }).click();
  await expect.poll(factors).toBe(0);
  await context.close();
});

test("rodapé público usa o ano de Brasília", async ({ page }) => {
  await page.goto("/anuncios");
  await expect(page.locator("footer")).toContainText(`© ${day().slice(0, 4)} EasyCARe`);
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(`© ${day().slice(0, 4)} EasyCARe`);
});
