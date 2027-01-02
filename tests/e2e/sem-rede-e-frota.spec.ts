import { expect, test, type Page } from "@playwright/test";
import { admin, catalogId, clientFor, createUser, createVehicle, day, login, must, uniquePlate } from "./support/db";
import { expectNoOverflow, hydrated, openOk } from "./support/page";
import { createWorkshop } from "./support/workshop";

const PHONE = { viewport: { width: 390, height: 844 } };
const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100).replace(/\s/g, " ");

async function conversation(label: string) {
  const [ws, customer] = await Promise.all([createWorkshop(label), createUser(`${label}-cliente`, { name: "Joana Rede" })]);
  const vehicle = await createVehicle(customer);
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: customer.id }).select("id"));
  const owner = await clientFor(ws.owner);
  const so = (await must(owner.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Revisão" }))) as string;
  const chat = (await must((await clientFor(customer)).rpc("open_conversation", { p_so: so }))) as string;
  return { ws, customer, owner, so, chat };
}
const status = (page: Page, s: string) => expect(page.locator(`[data-connection="${s}"]`)).toBeVisible({ timeout: 20_000 });
/** Um minuto do relógio da página, com tempo para as respostas da rede entre os passos. */
async function minute(page: Page) {
  for (let i = 0; i < 12; i++) { await page.clock.runFor(5500); await page.waitForTimeout(60); }
}

for (const mode of ["aparelho sem rede", "rede ligada, mas sem internet"] as const) {
  test(`conversa: um minuto com ${mode} guarda rascunho e mensagem`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { ws, customer, owner, chat } = await conversation("rede");
    const { page, context } = await login(browser, customer, PHONE);
    await page.clock.install();
    await page.goto(`/app/chat/${chat}`);
    await status(page, "live");
    const box = page.getByLabel("Mensagem", { exact: true }), log = page.getByRole("log");
    let loads = 0;
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) loads++; });
    const cut = async (off: boolean) => {
      if (mode === "aparelho sem rede") await context.setOffline(off);
      else if (off) await page.route("**/*", (r) => r.abort("internetdisconnected"));
      else await page.unroute("**/*");
    };
    await cut(true);
    await box.fill("Mensagem sem internet");
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    await status(page, "offline");
    await expect(page.getByText(/Sem internet\./)).toBeVisible();
    await box.fill("Rascunho pela metade");
    await minute(page);
    expect(loads).toBe(0);
    await status(page, "offline");
    await expect(box).toHaveValue("Rascunho pela metade");
    await expect(log.getByText("Mensagem sem internet")).toBeVisible();

    await page.screenshot({ path: test.info().outputPath("sem-rede.png") });
    await must(owner.from("chat_messages").insert({ conversation_id: chat, sender_id: ws.owner.id, sender_side: "workshop", kind: "text", body: "Resposta durante a queda" }).select("id"));
    await cut(false);
    await page.clock.runFor(7000);
    await expect(log.getByText("Resposta durante a queda")).toBeVisible();
    await expect(page.locator('[data-connection="offline"]')).toHaveCount(0);

    // Recarregar não perde nada; enviar apaga o que estava guardado.
    await page.reload();
    await expect(box).toHaveValue("Rascunho pela metade");
    await page.getByRole("button", { name: /Tentar de novo/ }).click();
    await expect(page.getByRole("button", { name: /Tentar de novo/ })).toHaveCount(0);
    await box.press("End");
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(box).toHaveValue("");
    const saved = () => page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("ec-chat:")).length);
    await expect.poll(saved).toBe(0);
    const bodies = (await must(admin().from("chat_messages").select("body").eq("conversation_id", chat).eq("sender_id", customer.id))).map((m) => m.body as string).sort();
    expect(bodies).toEqual(["Mensagem sem internet", "Rascunho pela metade"]);

    // Sair apaga o rascunho.
    await box.fill("Não pode ficar aqui");
    await expect.poll(saved).toBe(1);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("button", { name: /Menu da conta/ }).click();
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    await expect(page).toHaveURL(/\/entrar/);
    expect(await saved()).toBe(0);
    await context.close();
  });
}

test("conversa: sessão encerrada tira o rascunho do navegador, e entrar em outra aba continua de onde parou", async ({ browser }) => {
  const { ws, customer, chat } = await conversation("rasc");
  const { page, context } = await login(browser, customer, PHONE);
  await page.goto(`/app/chat/${chat}`);
  await status(page, "live");
  const box = page.getByLabel("Mensagem", { exact: true });
  const stored = (p: Page) => p.evaluate(() => Object.entries(sessionStorage).filter(([k]) => k.startsWith("ec-chat:")).map(([, v]) => v).join());
  await box.fill("Posso buscar amanhã?");
  await expect.poll(() => stored(page)).toContain("Posso buscar amanhã?");
  const cookies = await context.cookies();
  await context.clearCookies();
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText(/Sua sessão terminou/)).toBeVisible();
  await box.fill("Texto depois do fim");
  await expect.poll(() => stored(page)).toBe("");
  // Outra pessoa entra em outra aba: nada do que está na tela é guardado.
  const back = () => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  const other = await login(browser, ws.owner);
  await context.addCookies(await other.context.cookies());
  const asked = page.waitForResponse(/chat\/mensagens/);
  await back();
  await asked;
  await box.fill("Ainda não é a mesma pessoa");
  await page.waitForTimeout(300);
  expect(await stored(page)).toBe("");
  // A mesma pessoa volta: o texto continua, é guardado de novo e a mensagem sai.
  await context.clearCookies();
  await context.addCookies(cookies);
  await back();
  await expect.poll(() => stored(page)).toContain("Ainda não é a mesma pessoa");
  await page.getByRole("button", { name: /Tentar de novo/ }).click();
  await expect(page.getByRole("button", { name: /Tentar de novo/ })).toHaveCount(0);
  // Outra pessoa entra nesta mesma aba.
  await context.clearCookies();
  await context.addCookies(await other.context.cookies());
  await page.goto("/app");
  await hydrated(page);
  await expect.poll(() => stored(page)).toBe("");
  await other.context.close();
  await context.close();
});

test("lista de conversas sem internet avisa, não navega e atualiza na volta", async ({ browser }) => {
  const { ws, customer, owner, chat } = await conversation("lista");
  const { page, context } = await login(browser, customer, PHONE);
  await page.clock.install();
  await openOk(page, "/app/chat");
  await hydrated(page);
  await context.setOffline(true);
  await expect(page.getByText(/Sem internet\./)).toBeVisible();
  await minute(page);
  await expect(page.getByRole("heading", { name: "Conversas" })).toBeVisible();
  await must(owner.from("chat_messages").insert({ conversation_id: chat, sender_id: ws.owner.id, sender_side: "workshop", kind: "text", body: "Seu carro ficou pronto" }).select("id"));
  await context.setOffline(false);
  await page.clock.runFor(7000);
  await expect(page.getByText("Seu carro ficou pronto")).toBeVisible();
  await expect(page.getByText(/Sem internet\./)).toHaveCount(0);
  await context.close();
});

test("texto a 200%: orçamento inteiro e campo de mensagem utilizável", async ({ browser }) => {
  const { ws, customer, owner, so, chat } = await conversation("zoom");
  await must(owner.from("service_order_items").insert({ service_order_id: so, kind: "labor", description: "Retífica", quantity: 1, unit_price_cents: 12_345_678 }).select("id"));
  await must(owner.rpc("share_quote", { p_so: so }));
  for (const [user, path] of [[customer, `/app/chat/${chat}`], [ws.owner, `/app/oficina/conversas/${chat}`]] as const) {
    const { page, context } = await login(browser, user, PHONE);
    await page.goto(path);
    const box = page.getByLabel("Mensagem", { exact: true });
    await expect(box).toBeVisible();
    const before = (await box.boundingBox())!.width;
    await page.addStyleTag({ content: "html{font-size:200% !important}" });
    const total = page.getByRole("log").getByText("123.456,78");
    await expect(total).toBeVisible();
    // Nada dentro do balão passa da borda dele.
    const cut = await total.evaluate((el) => {
      const bubble = el.closest(".overflow-hidden")!;
      const edge = bubble.getBoundingClientRect().right + 1;
      return [...bubble.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > edge || x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== "inline").map((x) => x.textContent);
    });
    expect(cut).toEqual([]);
    expect((await box.boundingBox())!.width).toBeGreaterThanOrEqual(before);
    const form = (await page.locator("form", { has: box }).boundingBox())!;
    const send = (await page.getByRole("button", { name: "Enviar", exact: true }).boundingBox())!;
    expect(send.x + send.width).toBeLessThanOrEqual(form.x + form.width + 1);
    expect(send.width).toBeGreaterThanOrEqual(44);
    await total.scrollIntoViewIfNeeded();
    expect((await page.getByRole("log").boundingBox())!.height).toBeGreaterThan(260);
    await page.screenshot({ path: test.info().outputPath(`zoom-${path.split("/")[2]}.png`), fullPage: true });
    await context.close();
  }
});

test("frota de 60 veículos iguais: placa em toda parte, gráfico por veículo e total certo", async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await createUser("iguais", { plan: "fleet_pro" });
  const list = Array.from({ length: 60 }, (_, i) => ({ id: crypto.randomUUID(), plate: i < 58 ? uniquePlate() : null }));
  await must(admin().from("vehicles").insert(list.map((v) => ({
    ...v, vehicle_type: "pickup", make_name: "Fiat", model_name: "Strada", current_km: 57_714, manufacture_year: 2021, model_year: 2022, org_id: u.orgId, created_by: u.id,
  }))).select("id"));
  const month = day().slice(0, 7);
  await must(admin().from("maintenance_records").insert(list.map((v, i) => ({
    vehicle_id: v.id, org_id: u.orgId, title: `Revisão ${i + 1}`, performed_at: `${month}-01`, km: i ? 50_000 : 45_000, performer_type: "self", labor_cost_cents: 1000 * (i + 1), parts_cost_cents: 1, created_by: u.id,
  }))).select("id"));
  const total = 1000 * 1830 + 60;
  // Um item vencido por km no primeiro veículo, com intervalo e serviço de verdade: a tarefa diária de outro teste pode recalcular.
  const oil = await catalogId("engine_oil");
  const first = await must(admin().from("maintenance_records").select("id").eq("vehicle_id", list[0].id).single<{ id: string }>());
  await must(admin().from("maintenance_record_items").insert({ record_id: first.id, catalog_id: oil }).select("record_id"));
  await must(admin().from("maintenance_intervals").insert({ vehicle_id: list[0].id, catalog_id: oil, km_interval: 5000, source_type: "user_defined", confidence: "medium", is_active: true, created_by: u.id }).select("id"));
  await must(admin().from("maintenance_schedules").upsert({
    vehicle_id: list[0].id, catalog_id: oil, is_enabled: true, status: "overdue", due_by: "km", due_km: 50_000, remaining_km: -7714, remaining_days: -80, estimated_due_date: day(-80),
  }, { onConflict: "vehicle_id,catalog_id" }).select("id"));

  for (const viewport of [PHONE.viewport, { width: 1280, height: 900 }]) {
    const { page, context } = await login(browser, u, { viewport });
    const shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}-${viewport.width}.png`), fullPage: n === "relatorios" });
    const main = page.locator("main");
    for (const path of ["/app/manutencoes", "/app/historico"]) {
      await openOk(page, path);
      const options = await main.getByLabel("Veículo", { exact: true }).locator("option").allTextContents();
      expect(options).toHaveLength(61);
      expect(new Set(options).size).toBe(61);
      expect(options.filter((o) => o.includes(list[5].plate!))).toHaveLength(1);
      await expectNoOverflow(page);
    }
    await openOk(page, `/app/historico?veiculo=${list[1].id}`);
    await expect(main.locator("ol")).toContainText(list[1].plate!);
    await openOk(page, "/app/manutencoes");
    await main.getByLabel("Veículo", { exact: true }).selectOption({ label: `Fiat Strada · ${list[0].plate}` });
    await main.getByRole("button", { name: "Ver", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`veiculo=${list[0].id}`));
    await expect(main).toContainText(/passou 7\.714 km/);
    await shot("manutencoes");

    await openOk(page, "/app");
    await expect(main).toContainText("passou 7.714 km");
    await expect(main).not.toContainText("-7.714");
    await shot("inicio");

    await openOk(page, "/app/relatorios");
    const card = main.locator(".card", { has: page.getByRole("heading", { name: "Por veículo" }) });
    await expect(card.getByRole("listitem")).toHaveCount(9);
    await expect(card.getByRole("listitem").nth(2)).toContainText(list[57].plate!);
    await expect(card).toContainText("Outros 52 veículos");
    const cents = (await card.getByRole("listitem").locator(".num.ml-auto").allTextContents()).map((t) => Number(t.replace(/\D/g, "")));
    expect(cents.reduce((a, b) => a + b, 0)).toBe(total);
    await expect(main).toContainText(brl(total));
    await expectNoOverflow(page);
    await shot("relatorios");
    await context.close();
  }
});
