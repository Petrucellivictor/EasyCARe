import { expect, test } from "@playwright/test";
import { admin, clientFor, createUser, createVehicle, login, must } from "./support/db";
import { PDF, PNG } from "./support/page";

const RENAVAM = "00891749063"; // dígito verificador válido, número fictício
const CHASSI = "9BWZZZ377VT004251";

test("rascunho, documentos, moderação, anúncio público sem dados sensíveis, contato e denúncia", async ({ browser }) => {
  test.setTimeout(120_000);
  const [seller, mod, buyer] = await Promise.all([createUser("vende", { name: "Sérgio Vendedor" }), createUser("modera", { staff: "moderator" }), createUser("compra", { name: "Bia Compradora" })]);
  const plate = "ZXC4V56";
  await createVehicle(seller, { make_name: "Jeep", model_name: "Compass", plate: null, current_km: 61000 }).then((id) => must(admin().from("vehicles").update({ plate }).eq("id", id).select("id")));
  const title = `Jeep Compass e2e ${seller.id.slice(0, 8)}`;
  const s = await login(browser, seller);
  await s.page.goto("/app/classificados/novo");
  await s.page.locator("#title").fill(title);
  await s.page.locator("#price").fill("98.500,00");
  await s.page.locator("#condition").selectOption("good");
  await s.page.locator("#city").fill("Campinas");
  await s.page.locator("#state").selectOption("SP");
  await s.page.locator("#contact_phone").fill("(19) 98888-7777");
  await s.page.getByRole("button", { name: "Criar rascunho e enviar fotos" }).click();
  await expect(s.page.getByText("Rascunho criado.")).toBeVisible();
  const id = new URL(s.page.url()).pathname.split("/").pop()!;
  await s.page.locator('input[type="file"][accept*="image"]').first().setInputFiles(PNG);
  await expect(s.page.getByText("1 de 12")).toBeVisible();

  // Rascunho não aparece para ninguém de fora, e o dono não publica sozinho.
  const anonCtx = await browser.newContext();
  const anon = await anonCtx.newPage();
  await anon.goto(`/anuncios/${id}`);
  await expect(anon.getByText(title)).toHaveCount(0);
  const { error } = await (await clientFor(seller)).from("vehicle_listings").update({ status: "published" }).eq("id", id).select("id");
  expect(error).toBeTruthy();

  await s.page.locator("#renavam").fill("12345678901");
  await s.page.locator("#chassis").fill(CHASSI);
  await s.page.locator("#document").setInputFiles(PDF);
  await s.page.getByRole("checkbox", { name: /Declaro que os dados/ }).check();
  await s.page.getByRole("button", { name: "Enviar para análise" }).click();
  await expect(s.page.getByText("RENAVAM inválido.")).toBeVisible();
  await s.page.locator("#renavam").fill(RENAVAM);
  await s.page.getByRole("button", { name: "Enviar para análise" }).click();
  await expect(s.page.getByRole("heading", { name: "Em análise" })).toBeVisible();
  const stored = await must(admin().from("listing_verifications").select("*").eq("listing_id", id).single());
  expect(JSON.stringify(stored)).not.toContain(RENAVAM);
  expect(JSON.stringify(stored)).not.toContain(CHASSI);
  expect((await (await clientFor(seller)).from("listing_verifications").select("renavam_cipher").eq("listing_id", id)).data ?? []).toEqual([]);

  // Moderação
  const m = await login(browser, mod);
  await m.page.goto("/admin/classificados");
  const card = m.page.locator(".card").filter({ hasText: title });
  await card.getByRole("button", { name: /Abrir RENAVAM/ }).click();
  await expect(card.getByText(RENAVAM)).toBeVisible();
  await expect(card.getByText(CHASSI)).toBeVisible();
  await card.getByRole("button", { name: "Recusar" }).click();
  await expect(card.getByText("Escreva o motivo da recusa")).toBeVisible();
  await card.getByRole("button", { name: "Aprovar e publicar" }).click();
  await expect(m.page.locator(".card").filter({ hasText: title })).toHaveCount(0);

  // Público
  await anon.goto("/anuncios");
  await anon.getByRole("heading", { name: title }).getByRole("link").click();
  await expect(anon.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const html = await anon.content();
  for (const secret of [RENAVAM, CHASSI, plate, "988887777", "98888-7777", seller.email, "Sérgio Vendedor"]) expect.soft(html, `vazou ${secret}`).not.toContain(secret);
  await expect(anon.getByRole("link", { name: "Entrar para falar com o vendedor" })).toBeVisible();

  // Interessado
  const b = await login(browser, buyer);
  await b.page.goto(`/app/classificados/${id}`);
  await b.page.getByRole("button", { name: "Ver contato" }).click();
  await expect(b.page.getByRole("link", { name: /98888-7777/ })).toBeVisible();
  await b.page.getByRole("button", { name: "Enviar mensagem" }).click();
  await b.page.locator("#m-body").fill("Aceita troca por um carro menor?");
  await b.page.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(b.page.getByText("Mensagem enviada.")).toBeVisible();
  await b.page.getByText("Denunciar anúncio").click();
  await b.page.locator("#r-kind").selectOption("wrong_info");
  await b.page.locator("#r-reason").fill("O ano não confere.");
  await b.page.getByRole("button", { name: "Enviar denúncia" }).click();
  await expect(b.page.getByText("Denúncia enviada.")).toBeVisible();

  await s.page.reload();
  await expect(s.page.getByText("Aceita troca por um carro menor?")).toBeVisible();
  await m.page.goto("/admin/moderacao?aba=denuncias");
  await expect(m.page.getByText(title).first()).toBeVisible();

  // Pausar tira do ar
  await s.page.getByRole("button", { name: "Pausar anúncio" }).click();
  await expect(s.page.getByText("Anúncio pausado.")).toBeVisible();
  await anon.goto(`/anuncios/${id}`);
  await expect(anon.getByRole("heading", { name: title })).toHaveCount(0);
  for (const x of [s.context, m.context, b.context, anonCtx]) await x.close();
});

test("jet ski: análise pela inscrição e pelo título, uso em horas, sem RENAVAM nem Detran", async ({ browser }) => {
  test.setTimeout(120_000);
  const [seller, mod] = await Promise.all([createUser("jetvende", { name: "Nádia Náutica" }), createUser("jetmodera", { staff: "moderator" })]);
  const vehicle = await createVehicle(seller, { vehicle_type: "jetski", make_name: "Sea-Doo", model_name: "GTI", plate: null, current_km: 120 });
  const title = `Jet ski e2e ${seller.id.slice(0, 8)}`;
  const s = await login(browser, seller);
  await s.page.goto("/app/classificados/novo");
  await expect(s.page.getByText("Sem inscrição · 120 h")).toBeVisible();
  await s.page.locator("#title").fill(title);
  await s.page.locator("#price").fill("62.000,00");
  await s.page.locator("#condition").selectOption("good");
  await s.page.locator("#city").fill("Santos");
  await s.page.locator("#state").selectOption("SP");
  await s.page.getByRole("button", { name: "Criar rascunho e enviar fotos" }).click();
  await expect(s.page.getByText("Rascunho criado.")).toBeVisible();
  const id = new URL(s.page.url()).pathname.split("/").pop()!;
  await expect(s.page.getByText("Cadastre a inscrição em")).toBeVisible();
  await must(admin().from("vehicles").update({ hull_registration: "401-ABC12" }).eq("id", vehicle).select("id"));
  await s.page.reload();
  await expect(s.page.locator("#renavam, #chassis")).toHaveCount(0);
  await s.page.locator("#hull_number").fill("br-abc 1234");
  await s.page.locator("#document").setInputFiles(PDF);
  await s.page.getByRole("checkbox", { name: /vender esta embarcação/ }).check();
  await s.page.getByRole("button", { name: "Enviar para análise" }).click();
  await expect(s.page.getByRole("heading", { name: "Em análise" })).toBeVisible();

  const m = await login(browser, mod);
  await m.page.goto("/admin/classificados");
  const card = m.page.locator(".card").filter({ hasText: title });
  await expect(card.getByText("401-ABC12")).toBeVisible();
  await card.getByRole("button", { name: "Abrir título e número do casco" }).click();
  await expect(card.getByText("BRABC1234")).toBeVisible();
  await expect(card.getByText("RENAVAM", { exact: true })).toHaveCount(0);
  await card.getByRole("button", { name: "Aprovar e publicar" }).click();
  await expect(card).toHaveCount(0);

  const anonCtx = await browser.newContext();
  const anon = await anonCtx.newPage();
  await anon.goto("/anuncios?tipo=jetski&kmMax=150");
  await expect(anon.getByText("até 150 h")).toBeVisible();
  await anon.getByRole("heading", { name: title }).getByRole("link").click();
  await expect(anon.getByText("Horas de motor", { exact: true })).toBeVisible();
  await expect(anon.getByText("40••••2")).toBeVisible();
  await expect(anon.getByText(/consulta oficial à Marinha/)).toBeVisible();
  const html = await anon.content();
  for (const secret of ["401-ABC12", "BRABC1234", "120 km"]) expect.soft(html, `não devia aparecer: ${secret}`).not.toContain(secret);
  for (const x of [s.context, m.context, anonCtx]) await x.close();
});
