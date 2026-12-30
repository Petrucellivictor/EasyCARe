import { expect, test } from "@playwright/test";
import { addMember, admin, clientFor, createUser, createVehicle, login, must } from "./support/db";

async function company(owner: Awaited<ReturnType<typeof createUser>>, name: string, plan: "family" | "fleet" | "fleet_pro" = "family") {
  const id = (await must((await clientFor(owner)).rpc("create_organization", { p_name: name, p_kind: "company" }))) as string;
  await must(admin().rpc("change_org_plan", { p_org: id, p_plan_code: plan }));
  return id;
}

test("convite vira membro, e o motorista só registra", async ({ browser }) => {
  const [owner, driver, stranger] = await Promise.all([createUser("dono"), createUser("motorista", { name: "Carlos Motorista" }), createUser("estranho")]);
  const org = await company(owner, "Transportes e2e");
  const vehicle = await createVehicle(owner, { make_name: "Ford", model_name: "Transit", vehicle_type: "van" }, org);
  const a = await login(browser, owner);
  await a.page.goto("/app/conta");
  await a.page.getByRole("button", { name: /Transportes e2e.*Usar/ }).click();
  await expect(a.page).toHaveURL(/\/app$/);
  await a.page.goto("/app/conta");
  await a.page.locator("#email").fill(driver.email);
  await a.page.locator("#role").selectOption("driver");
  await a.page.getByRole("button", { name: "Criar convite" }).click();
  const text = await a.page.getByText(/\/convite\//).innerText();
  const link = /https?:\/\/\S+\/convite\/\S+/.exec(text)![0];

  const s = await login(browser, stranger);
  await s.page.goto(link);
  await expect(s.page.getByText(`Este convite é para ${driver.email}`)).toBeVisible();
  await s.context.close();

  const d = await login(browser, driver);
  await d.page.goto(link);
  await d.page.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(d.page).toHaveURL(/convite=aceito/);

  await d.page.goto("/app/garagem");
  await expect(d.page.getByRole("link", { name: /Ford Transit/ })).toBeVisible();
  await expect(d.page.getByRole("link", { name: "Cadastrar veículo" })).toHaveCount(0);
  await d.page.goto(`/app/veiculos/${vehicle}`);
  await expect(d.page.getByRole("link", { name: "Registrar manutenção" })).toBeVisible();
  await expect(d.page.getByRole("link", { name: "Editar", exact: true })).toHaveCount(0);
  await expect(d.page.getByRole("button", { name: "Arquivar veículo" })).toHaveCount(0);
  await d.page.locator("input#km").fill("40500");
  await d.page.getByRole("button", { name: "Atualizar quilometragem" }).click();
  await expect(d.page.getByText("Quilometragem atualizada")).toBeVisible();
  await d.page.goto("/app/conta");
  await expect(d.page.getByRole("heading", { name: "Convidar pessoa" })).toHaveCount(0);

  // O banco também recusa, mesmo sem a tela.
  const api = await clientFor(driver);
  await api.from("vehicles").update({ color: "Roxo" }).eq("id", vehicle);
  await api.from("organization_members").update({ role: "admin" }).eq("org_id", org).eq("user_id", driver.id);
  expect((await api.from("vehicles").insert({ org_id: org, created_by: driver.id, vehicle_type: "car", make_name: "X", model_name: "Y", current_km: 1 })).error).toBeTruthy();
  expect(await must(admin().from("vehicles").select("color").eq("id", vehicle).single())).toEqual({ color: null });
  expect(await must(admin().from("organization_members").select("role").eq("org_id", org).eq("user_id", driver.id).single())).toEqual({ role: "driver" });
  await a.context.close(); await d.context.close();
});

test("limite de pessoas do plano gratuito bloqueia o convite", async ({ browser }) => {
  const u = await createUser("limite-membros");
  const { page, context } = await login(browser, u);
  await page.goto("/app/conta");
  await expect(page.getByText(/O plano Gratuito permite até 1 pessoa/)).toBeVisible();
  const api = await clientFor(u);
  const { error } = await api.from("organization_invitations").insert({ org_id: u.orgId, email: "alguem@example.com", role: "viewer", token_hash: "a".repeat(64), invited_by: u.id });
  expect(error?.message).toContain("PLAN_MEMBER_LIMIT");
  await context.close();
});

test("cria conta da empresa e troca de conta sem misturar veículos", async ({ browser }) => {
  const u = await createUser("troca");
  await createVehicle(u, { make_name: "Renault", model_name: "Kwid" });
  const { page, context } = await login(browser, u);
  await page.goto("/app/conta");
  await page.locator("#new_org_name").fill("Frota Nova e2e");
  await page.locator("#kind").selectOption("company");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("Conta criada e selecionada.")).toBeVisible();
  await page.goto("/app/garagem");
  await expect(page.getByText("Sua garagem está vazia")).toBeVisible();
  await page.goto("/app/conta");
  await page.getByRole("button", { name: /Pessoal.*Usar/ }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/garagem");
  await expect(page.getByRole("link", { name: /Renault Kwid/ })).toBeVisible();
  await context.close();
});

test("exportação LGPD traz as seções novas e só os dados do titular", async ({ browser }) => {
  const [u, other] = await Promise.all([createUser("lgpd"), createUser("lgpd-outro")]);
  await createVehicle(u, { model_name: "Meu Carro" });
  await createVehicle(other, { model_name: "Carro Alheio" });
  const { context } = await login(browser, u);
  const res = await context.request.get("/api/me/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain("easycare-meus-dados.json");
  const body = await res.json() as Record<string, unknown[]> & { account: { email: string } };
  expect(body.account.email).toBe(u.email);
  for (const key of ["vehicles", "maintenance_records", "documents", "consents", "fuel_logs", "deadlines", "pre_trip_checklists", "appointments", "service_orders", "warranties", "messages_sent", "reviews",
    "listings", "listing_favorites", "listing_messages", "driver_license", "driver_periods", "odometer_devices", "assistant_consultations"]) expect.soft(Array.isArray(body[key]), key).toBe(true);
  expect(JSON.stringify(body)).toContain("Meu Carro");
  expect(JSON.stringify(body)).not.toContain("Carro Alheio");
  expect((await (await browser.newContext()).request.get("/api/me/export")).status()).toBe(401);
  await context.close();
});

test("concluir o pedido de exclusão apaga os dados pessoais e o acesso", async ({ browser }) => {
  const [person, boss] = await Promise.all([createUser("lgpd-sai", { name: "Titular Saindo" }), createUser("lgpd-admin", { staff: "admin" })]);
  const vehicle = await createVehicle(person);
  const req = await must((await clientFor(person)).from("data_subject_requests").insert({ user_id: person.id, kind: "deletion", details: "Quero sair" }).select("id").single<{ id: string }>());
  const { page, context } = await login(browser, boss);
  await page.goto("/admin/moderacao?aba=lgpd");
  const form = page.locator("form").filter({ has: page.locator(`input[value="${req.id}"]`) });
  await form.locator("select[name=status]").selectOption("completed");
  await form.locator("textarea").fill("Seus dados pessoais foram excluídos.");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByText(/Marque a confirmação/)).toBeVisible();
  await form.locator("select[name=status]").selectOption("completed");
  await form.locator("textarea").fill("Seus dados pessoais foram excluídos.");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator(`input[value="${req.id}"]`)).toHaveCount(0);
  expect(await must(admin().from("profiles").select("full_name, phone").eq("id", person.id).single())).toEqual({ full_name: "Conta excluída", phone: null });
  expect(await must(admin().from("vehicles").select("plate").eq("id", vehicle).single())).toEqual({ plate: null });
  await expect(clientFor(person)).rejects.toThrow();
  await context.close();
});

test("quem sai ou é removido da conta perde o acesso na hora", async ({ browser }) => {
  const [owner, member] = await Promise.all([createUser("remove-dono"), createUser("removido")]);
  const org = await company(owner, "Empresa Remove");
  const vehicle = await createVehicle(owner, {}, org);
  await addMember(org, member, "manager");
  const { page, context } = await login(browser, member);
  expect((await page.goto(`/app/veiculos/${vehicle}`))?.status()).toBe(200);
  await must(admin().from("organization_members").delete().eq("org_id", org).eq("user_id", member.id).select("user_id"));
  expect((await page.goto(`/app/veiculos/${vehicle}`))?.status()).toBe(404);
  await context.close();
});
