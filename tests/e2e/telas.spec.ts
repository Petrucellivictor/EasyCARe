import { expect, test } from "@playwright/test";
import { addMember, admin, catalogId, createUser, createVehicle, login, must } from "./support/db";
import { createWorkshop } from "./support/workshop";
import { expectNoOverflow, hydrated } from "./support/page";

const PHONE = { viewport: { width: 390, height: 844 } };

test("menu do celular não confunde a busca de oficinas com o painel da oficina", async ({ browser }) => {
  const { owner } = await createWorkshop("menu");
  const { page, context } = await login(browser, owner, PHONE);
  const bar = page.getByRole("navigation", { name: "Atalhos" });
  await page.goto("/app/oficinas");
  await expect(bar.getByRole("link", { name: "Garagem" })).toBeVisible();
  await expect(bar.locator("[aria-current=page]")).toHaveCount(0);
  await page.goto("/app/oficina/agenda");
  await expect(bar.getByRole("link", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
  await context.close();
});

test("aba ativa do veículo aparece inteira e o carro não cobre os botões", async ({ browser }) => {
  const u = await createUser("abas");
  const id = await createVehicle(u);
  const { page, context } = await login(browser, u, PHONE);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const aba of ["visao", "historico", "especificacoes"]) {
      await page.goto(`/app/veiculos/${id}?aba=${aba}`);
      const tabs = page.getByRole("navigation", { name: "Seções do veículo" });
      await tabs.scrollIntoViewIfNeeded(); // na visão geral, as abas vêm depois da cena
      await expect(tabs.locator("[aria-current=page]")).toBeInViewport({ ratio: 0.99 });
    }
    const car = await page.locator("main canvas").first().boundingBox(); // no celular o retrato sai das outras abas
    if (width === 1280) expect(car).not.toBeNull();
    for (const name of ["Atualizar km", "Registrar manutenção", "Checklist", "Km automática", "Sintomas", "Editar"]) {
      const b = (await page.getByRole(name === "Atualizar km" ? "button" : "link", { name, exact: true }).first().boundingBox())!;
      const overlap = car !== null && b.x < car.x + car.width && car.x < b.x + b.width && b.y < car.y + car.height && car.y < b.y + b.height;
      expect.soft(overlap, `${name} em ${width}px`).toBe(false);
      expect.soft(Math.round(b.height * 100) / 100, `altura de ${name}`).toBeGreaterThanOrEqual(44);
    }
  }
  await context.close();
});

test("menu completo marca a tela atual e cabe no computador", async ({ browser }) => {
  const { owner } = await createWorkshop("lateral");
  const { page, context } = await login(browser, owner, { viewport: { width: 1280, height: 844 } });
  for (const path of ["/app/classificados", "/app/oficina/perfil"]) {
    await page.goto(path);
    await hydrated(page);
    await page.getByRole("button", { name: "Mais", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "Menu principal" }).locator("[aria-current=page]")).toBeInViewport({ ratio: 0.99 });
  }
  await context.close();
});

test("registro rápido atualiza a km sem sair da tela e some para quem só lê", async ({ browser }) => {
  const [owner, viewer] = await Promise.all([createUser("rapido", { plan: "family" }), createUser("rapido-leitor")]);
  const id = await createVehicle(owner);
  const { current_km } = await must(admin().from("vehicles").select("current_km").eq("id", id).single<{ current_km: number }>());
  const { page, context } = await login(browser, owner, PHONE);
  await page.goto("/app/historico");
  const plus = page.getByRole("button", { name: "Novo registro" });
  await plus.click();
  const sheet = page.getByRole("dialog", { name: "Novo registro" });
  await expect(sheet.getByLabel(/Quilometragem no painel/)).toBeFocused();
  await sheet.getByLabel(/Quilometragem no painel/).fill(String(current_km + 320));
  await sheet.getByRole("button", { name: "Salvar quilometragem" }).click();
  await expect.poll(async () => (await must(admin().from("vehicles").select("current_km").eq("id", id).single<{ current_km: number }>())).current_km).toBe(current_km + 320);
  await expect(page).toHaveURL(/\/app\/historico$/);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(plus).toBeFocused();
  await context.close();

  await addMember(owner.orgId, viewer, "viewer");
  const r = await login(browser, viewer);
  await r.page.goto("/app/conta");
  await r.page.getByRole("button", { name: /Usar/ }).click();
  await expect(r.page.getByRole("heading", { name: "Nome da conta" })).toHaveCount(0);
  await r.page.goto("/app");
  await expect(r.page.getByRole("link", { name: "Abrir veículo" })).toBeVisible();
  await expect(r.page.getByRole("button", { name: /Novo registro|Atualizar km/ })).toHaveCount(0);
  await r.context.close();
});

test("quem só lê vê as especificações em português, sem código", async ({ browser }) => {
  const [owner, viewer] = await Promise.all([createUser("specs", { plan: "family" }), createUser("leitor")]);
  const id = await createVehicle(owner);
  await addMember(owner.orgId, viewer, "viewer");
  await must(admin().from("vehicle_specifications").insert({ vehicle_id: id, oil_spec: "Valor de teste", oil_capacity_l: 3.5, source_reference: "Manual, p. 10" }).select("id"));
  const { page, context } = await login(browser, viewer);
  await page.goto("/app/conta");
  await page.getByRole("button", { name: /Usar/ }).click();
  await expect(page.getByRole("heading", { name: "Nome da conta" })).toHaveCount(0); // já é a conta em que só lê
  await page.goto(`/app/veiculos/${id}?aba=especificacoes`);
  await expect(page.getByText("Especificação do óleo")).toBeVisible();
  await expect(page.getByText("3,5", { exact: true })).toBeVisible();
  await expect(page.getByText("Fonte: Manual, p. 10")).toBeVisible();
  await expect(page.getByText(/oil_spec|vehicle_id|"/)).toHaveCount(0);
  await context.close();
});

test("assinatura e LGPD em português; plano gratuito não renova", async ({ browser }) => {
  const u = await createUser("rotulos");
  await must(admin().from("subscriptions").update({ current_period_end: "2027-06-01T12:00:00Z" }).eq("org_id", u.orgId).select("id"));
  await must(admin().from("payments").insert({ org_id: u.orgId, gateway: "asaas", gateway_payment_id: `e2e-${u.id}`, amount_cents: 1990, status: "overdue", due_date: "2026-12-01" }).select("id"));
  await must(admin().from("data_subject_requests").insert({ user_id: u.id, kind: "portability", status: "in_progress" }).select("id"));
  const { page, context } = await login(browser, u);
  await page.goto("/app/assinatura");
  await expect(page.getByText("Vencido", { exact: true })).toBeVisible();
  await expect(page.getByText("01/12/2026")).toBeVisible();
  // Só o que está à vista: o formulário fechado dos planos pagos cita o Asaas, e assinatura.spec.ts publica planos em paralelo.
  await expect(page.getByText(/Renova em|overdue|Asaas/).filter({ visible: true })).toHaveCount(0);
  await page.goto("/app/configuracoes");
  await expect(page.getByText(/Portabilidade · Em andamento/)).toBeVisible();
  await expect(page.getByText(/VAPID|Supabase|in_progress/)).toHaveCount(0);
  await context.close();
});

test("garagem cheia explica o limite e leva aos planos", async ({ browser }) => {
  const u = await createUser("cheia");
  await createVehicle(u);
  await createVehicle(u);
  const { page, context } = await login(browser, u, PHONE);
  await page.goto("/app/garagem");
  await expect(page.getByText("2 de 2 veículos ativos no plano Gratuito")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cadastrar veículo" })).toHaveCount(0);
  await page.getByRole("link", { name: "Ver planos" }).click();
  await expect(page).toHaveURL(/\/app\/assinatura$/);
  await page.goto("/app/veiculos/novo");
  await expect(page.getByText("Sua garagem está cheia")).toBeVisible();
  await context.close();
});

test("veículo sem plano aparece como não configurado, nunca em dia", async ({ browser }) => {
  const u = await createUser("sem-plano");
  await createVehicle(u);
  const { page, context } = await login(browser, u, PHONE);
  await page.goto("/app");
  await expect(page.getByText("Plano não configurado")).toHaveCount(1);
  await expect(page.getByText("Configure o plano de manutenção para ver a próxima parada.")).toBeVisible();
  await expect(page.getByText(/Plano em dia|Nada pede atenção|Nada pendente/)).toHaveCount(0);
  await context.close();
});

test("início separa falta da última realização e leva ao registro do item", async ({ browser }) => {
  const u = await createUser("sem-ultima");
  const id = await createVehicle(u);
  const item = await catalogId("engine_oil");
  await must(admin().from("maintenance_schedules").upsert({ vehicle_id: id, catalog_id: item, is_enabled: true, status: "needs_baseline" }, { onConflict: "vehicle_id,catalog_id" }).select("id"));
  const { page, context } = await login(browser, u, PHONE);
  await page.goto("/app");
  await expect(page.getByText(/Falta informar a última realização/).first()).toBeVisible();
  await expect(page.getByText(/Plano não configurado|Plano em dia|Nada pede atenção|Nada pendente|[Cc]onfigure o plano/)).toHaveCount(0);
  await page.getByRole("link", { name: "Informar a última realização", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${id}/registrar\\?item=${item}$`));
  // O cartão da garagem tem o mesmo atalho, sem deixar de abrir o veículo.
  await page.goto("/app/garagem");
  await page.getByRole("link", { name: /Falta informar a última realização/ }).click();
  await expect(page).toHaveURL(new RegExp(`/registrar\\?item=${item}$`));
  await page.goto("/app/garagem");
  await page.getByRole("main").getByRole("link", { name: /Volkswagen Gol/ }).click();
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${id}$`));
  await context.close();
});

test("veículo da página inicial cabe no celular e responde ao toque e ao teclado", async ({ page }) => {
  await page.setViewportSize(PHONE.viewport);
  await page.goto("/");
  const scene = page.getByRole("region", { name: "Raio-X do veículo" });
  await expect(scene.getByRole("button", { name: /^Motor: Próxima\. Óleo e filtro, em 700 km/ })).toBeVisible();
  // A régua adianta a quilometragem e a situação muda em texto, não só na cor.
  await scene.getByRole("slider", { name: "Viagem no tempo" }).press("PageUp");
  await expect(scene.getByRole("button", { name: /^Motor: Vencida\. Óleo e filtro, passou 300 km/ })).toBeVisible();
  await scene.getByRole("button", { name: /^Motor:/ }).press("Enter");
  await expect(scene.getByRole("group", { name: "Motor" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(scene.getByRole("button", { name: /^Motor:/ })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const name of ["Anúncios", "Termos de Uso", "Privacidade"]) {
    expect((await page.getByRole("navigation", { name: "Rodapé" }).getByRole("link", { name }).boundingBox())!.height, name).toBeGreaterThanOrEqual(44);
  }
});

test("cena 3D: desenho derrubado volta sozinho, e sem WebGL tudo continua em texto", async ({ browser }) => {
  const context = await browser.newContext({ ...PHONE, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  const scene = page.getByRole("region", { name: "Raio-X do veículo" }), motor = scene.getByRole("button", { name: /^Motor/ }).first();
  await expect(motor).toBeVisible();
  await scene.locator("canvas").evaluate((c: HTMLCanvasElement) => { c.dataset.velho = "1"; c.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext(); });
  await expect(scene.locator("canvas:not([data-velho])")).toHaveClass(/opacity-100/);
  await expect(motor).toBeVisible();

  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind.startsWith("webgl") ? null : Reflect.apply(real, this, [kind, ...rest]); } as typeof real;
  });
  await page.reload();
  await expect(scene.locator("canvas")).toHaveCount(0);
  await expect(motor).toContainText("Próxima, em 700 km");
  await scene.getByRole("slider", { name: "Viagem no tempo" }).press("PageUp");
  await expect(motor).toContainText("Vencida, passou 300 km");
  await motor.press("Enter");
  await expect(scene.getByText("vence aos 49.200 km")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(motor).toBeFocused();
  await expectNoOverflow(page);
  await context.close();
});

test("texto muito grande: a cena 3D continua do tamanho da tela", async ({ browser }) => {
  const context = await browser.newContext({ ...PHONE, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("ec-text", "larger"));
  await page.goto("/");
  const box = (await page.getByRole("region", { name: "Raio-X do veículo" }).boundingBox())!;
  expect(Math.abs(box.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.width - 390)).toBeLessThanOrEqual(2);
  await expectNoOverflow(page);
  await context.close();
});
