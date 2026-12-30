import { expect, test } from "@playwright/test";
import { createUser, createVehicle, login, setPlan, admin, must } from "./support/db";

test("recursos da frota seguem o plano: gratuito, Frota e Frota Pro", async ({ browser }) => {
  const u = await createUser("frota");
  await createVehicle(u, { make_name: "Mercedes", model_name: "Sprinter", vehicle_type: "van" });
  const { page, context } = await login(browser, u);
  await page.goto("/app/frota");
  await expect(page.getByRole("heading", { name: "Painel de frota" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Exportar planilha" })).toHaveCount(0);
  expect((await context.request.get("/app/frota/exportar")).headers()["content-type"] ?? "").not.toContain("csv");

  await setPlan(u.orgId, "fleet");
  await page.goto("/app/frota");
  await expect(page.getByText("Mercedes Sprinter").first()).toBeVisible();
  const csv = await context.request.get("/app/frota/exportar");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Sprinter");
  await page.goto("/app/frota/auditoria");
  await expect(page.getByRole("heading", { name: "Auditoria da conta" })).toBeVisible();
  await expect(page.getByText("Disponível em Frota Pro")).toBeVisible();

  await setPlan(u.orgId, "fleet_pro");
  await page.goto("/app/frota/auditoria");
  await expect(page.getByText("Disponível em Frota Pro")).toHaveCount(0);
  await page.goto("/app/frota/integracoes");
  await expect(page.getByRole("heading", { name: "Nova chave" })).toBeVisible();
  await context.close();
});

test("chave da API lê só a própria conta, respeita permissão e para ao ser revogada", async ({ browser, request }) => {
  const [u, other] = await Promise.all([createUser("api", { plan: "fleet_pro" }), createUser("api-outra")]);
  const [mine, theirs] = await Promise.all([createVehicle(u, { model_name: "Da Frota", current_km: 1000 }), createVehicle(other)]);
  const { page, context } = await login(browser, u);
  await page.goto("/app/frota/integracoes");
  await page.locator("#key-name").fill("ERP e2e");
  await page.getByRole("button", { name: "Criar chave" }).click();
  const secret = await page.getByTestId("secret").innerText();
  const headers = { authorization: `Bearer ${secret}` };

  const list = await request.get("/api/v1/vehicles", { headers });
  expect(list.status()).toBe(200);
  const { data } = await list.json() as { data: { id: string; model: string }[] };
  expect(data.map((v) => v.id)).toEqual([mine]);
  expect((await request.get(`/api/v1/vehicles/${theirs}`, { headers })).status()).toBe(404);
  expect((await request.get("/api/v1/vehicles")).status()).toBe(401);
  expect((await request.post(`/api/v1/vehicles/${mine}/odometer`, { headers, data: { odometer_km: 2000 } })).status()).toBe(403);
  const saved = await must(admin().from("org_api_keys").select("*").eq("org_id", u.orgId));
  expect(JSON.stringify(saved)).not.toContain(secret);

  await page.reload();
  await expect(page.getByTestId("secret")).toHaveCount(0);
  await page.getByRole("button", { name: "Revogar", exact: true }).click();
  await page.getByRole("button", { name: "Revogar chave" }).click();
  await expect(page.getByText("Revogada", { exact: true })).toBeVisible();
  expect((await request.get("/api/v1/vehicles", { headers })).status()).toBe(401);
  await context.close();
});

test("chave com permissão de escrita atualiza a quilometragem e recusa valor menor", async ({ browser, request }) => {
  const u = await createUser("api-km", { plan: "fleet_pro" });
  const id = await createVehicle(u, { current_km: 1000 });
  const { page, context } = await login(browser, u);
  await page.goto("/app/frota/integracoes");
  await page.locator("#key-name").fill("Rastreador e2e");
  await page.getByLabel("Enviar quilometragem").check();
  await page.getByRole("button", { name: "Criar chave" }).click();
  const headers = { authorization: `Bearer ${await page.getByTestId("secret").innerText()}` };
  const send = (km: unknown) => request.post(`/api/v1/vehicles/${id}/odometer`, { headers, data: { odometer_km: km } });
  expect((await send(1100)).status()).toBe(201);
  expect((await send(90_000)).status(), "salto impossível").toBe(422);
  expect((await send(1050)).status()).toBeGreaterThanOrEqual(400);
  expect((await send(-5)).status()).toBe(400);
  expect(await must(admin().from("vehicles").select("current_km").eq("id", id).single())).toEqual({ current_km: 1100 });
  await context.close();
});
