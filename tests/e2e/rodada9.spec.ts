import { expect, test } from "@playwright/test";
import { addMember, admin, catalogId, clientFor, createUser, createVehicle, login, must, type TestUser } from "./support/db";
import { required } from "./support/env";
import { hydrated, openOk } from "./support/page";
import { createWorkshop } from "./support/workshop";

const PHONE = { viewport: { width: 390, height: 844 } };
const km = async (id: string) => (await must(admin().from("vehicles").select("current_km").eq("id", id).single<{ current_km: number }>())).current_km;
const cookie = (u: Pick<TestUser, "orgId">) => ({ name: "ec_org", value: u.orgId, url: required("NEXT_PUBLIC_APP_URL") });

test("registro rápido grava no veículo certo com muitos veículos e com duas contas", async ({ browser }) => {
  const [u, other] = await Promise.all([createUser("r9-dono", { plan: "fleet_pro" }), createUser("r9-outra", { plan: "family" })]);
  await addMember(other.orgId, u, "manager");
  const first = await createVehicle(u, { model_name: "Primeiro" });
  await must(admin().from("vehicles").insert(Array.from({ length: 104 }, (_, i) => ({ vehicle_type: "car", make_name: "Teste", model_name: `Meio ${i}`, current_km: 1000, org_id: u.orgId, created_by: u.id }))).select("id"));
  const last = await createVehicle(u, { model_name: "Ultimo" });
  const theirs = await createVehicle(other, { model_name: "Da Outra Conta" });
  const { page, context } = await login(browser, u, PHONE);
  await context.addCookies([cookie(u)]);
  for (const [id, name] of [[last, "Ultimo"], [theirs, "Da Outra Conta"]]) {
    await openOk(page, `/app/veiculos/${id}`);
    await hydrated(page);
    await page.getByRole("button", { name: "Atualizar km" }).click();
    const sheet = page.getByRole("dialog", { name: "Novo registro" });
    await expect(sheet.getByLabel("Veículo").locator("option:checked")).toContainText(name);
    await sheet.getByLabel("Quilometragem no painel").fill("40300");
    await sheet.getByRole("button", { name: "Salvar quilometragem" }).click();
    await expect.poll(() => km(id)).toBe(40300);
    await page.keyboard.press("Escape");
  }
  expect(await km(first)).toBe(40000);

  // Sem um veículo indicado, ou com um que não é desta conta, o painel pergunta.
  for (const path of ["/app/historico", `/app/veiculos/${theirs}`]) {
    await openOk(page, path);
    await hydrated(page);
    await page.getByRole("button", { name: "Novo registro" }).click();
    const sheet = page.getByRole("dialog", { name: "Novo registro" });
    await expect(sheet.getByLabel("Veículo")).toHaveValue("");
    await expect(sheet.getByRole("button", { name: "Salvar quilometragem" })).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
  await context.close();
});

test("motorista restrito só recebe ações dos próprios veículos", async ({ browser }) => {
  const [boss, driver] = await Promise.all([createUser("r9-chefe", { plan: "fleet" }), createUser("r9-motorista")]);
  await addMember(boss.orgId, driver, "driver");
  const alheio = await createVehicle(boss, { model_name: "Alheio" });
  await must(admin().from("maintenance_schedules").upsert({ vehicle_id: alheio, catalog_id: await catalogId("engine_oil"), is_enabled: true, status: "needs_baseline" }, { onConflict: "vehicle_id,catalog_id" }).select("id"));
  expect((await (await clientFor(boss)).rpc("set_drivers_only_assigned", { p_org: boss.orgId, p_on: true })).error).toBeNull();
  const { page, context } = await login(browser, driver, PHONE);
  await context.addCookies([cookie(boss)]);
  await openOk(page, "/app/manutencoes?filtro=configurar");
  await hydrated(page);
  await expect(page.getByRole("main").getByText(/Alheio/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^Registrar/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Novo registro" }).click();
  const sheet = page.getByRole("dialog", { name: "Novo registro" });
  await expect(sheet.getByText("Nenhum veículo desta conta está com você.")).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Cadastrar veículo" })).toHaveCount(0);
  await expect(sheet.getByText("Alheio")).toHaveCount(0);
  await context.close();
});

test("confirmar horário no painel da oficina avisa e leva o foco; a barra do topo fica fixa", async ({ browser }) => {
  const [{ owner, id }, customer] = await Promise.all([createWorkshop("r9-painel"), createUser("r9-cliente")]);
  const vehicle = await createVehicle(customer);
  const service = await must(admin().from("workshop_services").select("id").eq("workshop_id", id).single<{ id: string }>());
  const when = new Date(Date.now() + 3 * 86_400_000); when.setUTCHours(13, 0, 0, 0);
  await must((await clientFor(customer)).from("appointments").insert({ org_id: customer.orgId, vehicle_id: vehicle, workshop_id: id, requested_by: customer.id, requested_start: when.toISOString(), service_ids: [service.id] }).select("id"));
  const { page, context } = await login(browser, owner, { viewport: { width: 1280, height: 500 } });
  await openOk(page, "/app/oficina");
  await hydrated(page);
  await page.getByRole("button", { name: "Confirmar horário" }).click();
  const notice = page.getByRole("status").filter({ hasText: "Horário confirmado." });
  await expect(notice).toBeVisible();
  await expect(notice.locator("xpath=..")).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(page.getByRole("link", { name: "Nova OS" })).toBeInViewport({ ratio: 0.99 });
  // A barra fixa não pode cobrir o logotipo do menu.
  await page.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: "EasyCARe", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await context.close();
});
