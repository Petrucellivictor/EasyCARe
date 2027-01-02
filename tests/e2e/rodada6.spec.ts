import { expect, test } from "@playwright/test";
import { addMember, admin, clientFor, createUser, createVehicle, day, login, must, uniquePlate } from "./support/db";
import { required } from "./support/env";
import { expectNoOverflow, openOk } from "./support/page";
import { createWorkshop } from "./support/workshop";

test("oficinas do administrador: busca por nome e CNPJ, páginas e volta à mesma busca", async ({ browser }) => {
  const boss = await createUser("busca-adm", { staff: "admin" });
  const tag = boss.id.slice(0, 8);
  const digits = String(Date.now()).padStart(14, "7");
  const cnpj = digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  const rows = await must(admin().from("workshops").insert(Array.from({ length: 27 }, (_, i) => ({
    name: `Mecânica ${tag} ${String(i).padStart(2, "0")}`, cnpj: i === 0 ? digits : null, status: i === 26 ? "suspended" : "pending", created_by: boss.id,
  }))).select("id, name")) as { id: string; name: string }[];
  try {
    const { page, context } = await login(browser, boss, { viewport: { width: 390, height: 844 } });
    const cards = page.locator("main h2");
    await openOk(page, "/admin/oficinas");
    await page.getByLabel("Nome ou CNPJ").fill(`mecanica ${tag}`);
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(cards).toHaveCount(25);
    await expect(page.getByText("Mostrando 1 a 25 de 26")).toBeVisible();
    await expect(page.getByRole("link", { name: /\(26\)/ })).toBeVisible();
    await expectNoOverflow(page);
    await page.getByRole("link", { name: "Próxima" }).click();
    await expect(cards).toHaveCount(1);
    // A ação volta à busca. A página 2 deixou de existir e a lista mostra a primeira.
    await page.getByRole("button", { name: "Aprovar" }).click();
    await expect(page.getByText("Oficina aprovada e avisada.")).toBeVisible();
    await expect(page.getByLabel("Nome ou CNPJ")).toHaveValue(`mecanica ${tag}`);
    await expect(cards).toHaveCount(25);
    await page.getByRole("link", { name: /\(1\)/ }).last().click();
    await expect(cards).toHaveCount(1);
    for (const q of [cnpj, digits, cnpj.slice(3)]) {
      await openOk(page, `/admin/oficinas?q=${encodeURIComponent(q)}`);
      await expect(cards).toHaveText([new RegExp(`${tag} 00`)]);
    }
    await openOk(page, `/admin/oficinas?status=suspended&q=${digits}`);
    await expect(page.getByText("Há resultados em outra situação.")).toBeVisible();
    await context.close();
  } finally {
    await admin().from("workshops").delete().in("id", rows.map((r) => r.id));
  }
});

test("alerta diz a placa só entre veículos iguais, e sem provedor nada fica para reenviar", async ({ request }) => {
  const u = await createUser("placa-alerta", { plan: "fleet" });
  const plates = [uniquePlate(), uniquePlate()];
  const twins = await Promise.all(plates.map((plate) => createVehicle(u, { plate })));
  const alone = await createVehicle(u, { model_name: "Kombi", plate: uniquePlate() });
  await must((await clientFor(u)).from("vehicle_deadlines").insert([...twins, alone].map((vehicle_id) => ({ vehicle_id, org_id: u.orgId, kind: "ipva", title: "IPVA", due_on: day(5) }))).select("id"));
  await request.get("/api/cron/maintenance", { headers: { authorization: `Bearer ${required("CRON_SECRET")}` }, timeout: 90_000 });
  const got = await must(admin().from("notifications").select("vehicle_id, body, notification_deliveries(channel, status)").eq("user_id", u.id).eq("kind", "document_expiring")) as { vehicle_id: string; body: string; notification_deliveries: { status: string }[] }[];
  expect(got).toHaveLength(3);
  const body = (id: string) => got.find((n) => n.vehicle_id === id)!.body;
  twins.forEach((id, i) => expect(body(id)).toContain(plates[i]));
  expect(body(alone)).toContain("Volkswagen Kombi 2021 vence");
  expect(got.flatMap((n) => n.notification_deliveries.map((d) => d.status))).toEqual(["skipped", "skipped", "skipped"]);
});

test("motorista com a regra ligada consulta o veículo dos outros e não registra nele", async ({ browser }) => {
  const [boss, driver] = await Promise.all([createUser("r6-chefe", { plan: "fleet" }), createUser("r6-motorista")]);
  await addMember(boss.orgId, driver, "driver");
  const id = await createVehicle(boss, { model_name: "Consulta" });
  const api = await clientFor(boss);
  await must(api.rpc("record_maintenance", { p_vehicle: id, p_title: "Serviço antigo", p_performed_at: day(-1), p_km: 45000, p_performer: "self", p_catalog_ids: [] }));
  expect((await api.rpc("set_drivers_only_assigned", { p_org: boss.orgId, p_on: true })).error).toBeNull();
  const { page, context } = await login(browser, driver, { viewport: { width: 390, height: 844 } });
  await context.addCookies([{ name: "ec_org", value: boss.orgId, url: required("NEXT_PUBLIC_APP_URL") }]);
  await openOk(page, "/app/frota");
  await expect(page.getByText("Os outros veículos da conta ficam só para consulta.")).toBeVisible();
  await openOk(page, `/app/veiculos/${id}?aba=historico`);
  await expect(page.getByText("Serviço antigo").first()).toBeVisible();
  expect((await (await clientFor(driver)).from("vehicle_odometer_readings").insert({ vehicle_id: id, km: 46000, recorded_by: driver.id })).error?.message).toMatch(/row-level security/);
  await context.close();
});

test("motorista com a regra ligada não responde à oficina pelo veículo dos outros", async ({ browser }) => {
  const [ws, boss, driver] = await Promise.all([createWorkshop("r6-oficina"), createUser("r6-gestor", { plan: "fleet" }), createUser("r6-mot")]);
  await addMember(boss.orgId, driver, "driver");
  const [mine, other] = [await createVehicle(boss, { model_name: "Meu" }), await createVehicle(boss, { model_name: "Alheio" })];
  const api = await clientFor(boss), shop = await clientFor(ws.owner);
  await must(api.rpc("assign_vehicle_driver", { p_vehicle: mine, p_user: driver.id, p_primary: true, p_starts_on: day() }));
  expect((await api.rpc("set_drivers_only_assigned", { p_org: boss.orgId, p_on: true })).error).toBeNull();
  const start = new Date(Date.now() + 3 * 86_400_000); start.setUTCMinutes(0, 0, 0);
  const at = (h: number) => new Date(start.getTime() + h * 3_600_000).toISOString();
  const ids: string[] = [];
  for (const [i, v] of [mine, other].entries()) {
    const a = await must(api.from("appointments").insert({ vehicle_id: v, org_id: boss.orgId, workshop_id: ws.id, requested_by: boss.id, requested_start: at(i) }).select("id").single<{ id: string }>());
    await must(shop.from("appointments").update({ status: "reschedule_proposed", confirmed_start: at(24 + i) }).eq("id", a.id).select("id"));
    ids.push(a.id);
  }
  const chat = (await must(api.rpc("open_conversation", { p_so: null, p_appointment: ids[1] }))) as string;

  const { page, context } = await login(browser, driver, { viewport: { width: 390, height: 844 } });
  await context.addCookies([{ name: "ec_org", value: boss.orgId, url: required("NEXT_PUBLIC_APP_URL") }]);
  await openOk(page, "/app/agendamentos");
  const row = (name: string) => page.locator("main li").filter({ hasText: name }).filter({ hasText: ws.name }).first();
  await expect(row("Alheio").getByText(/Este veículo não está com você/)).toBeVisible();
  await expect(row("Alheio").getByRole("button")).toHaveCount(0);
  await expectNoOverflow(page);
  await openOk(page, `/app/chat/${chat}`);
  await expect(page.getByText(/Este veículo não está com você/)).toBeVisible();
  await expect(page.getByLabel("Mensagem", { exact: true })).toHaveCount(0);
  const mot = await clientFor(driver);
  expect((await mot.from("appointments").update({ status: "canceled" }).eq("id", ids[1])).error?.message).toContain("VEHICLE_NOT_ASSIGNED");

  await openOk(page, "/app/agendamentos");
  // A regra muda com a página aberta: a recusa também diz o motivo.
  await must(api.from("vehicle_drivers").select("id").eq("vehicle_id", mine).single<{ id: string }>()).then(async (d) => expect((await api.rpc("end_vehicle_driver", { p_id: d.id })).error).toBeNull());
  await row("Meu").getByRole("button", { name: "Cancelar" }).click();
  await row("Meu").getByRole("button", { name: "Cancelar agendamento" }).click();
  await expect(page).toHaveURL(/erro=veiculo/);
  await must(api.rpc("assign_vehicle_driver", { p_vehicle: mine, p_user: driver.id, p_primary: true, p_starts_on: day() }));
  await openOk(page, "/app/agendamentos");
  await row("Meu").getByRole("button", { name: /^Aceitar/ }).click();
  await expect.poll(async () => (await must(admin().from("appointments").select("status").eq("id", ids[0]).single<{ status: string }>())).status).toBe("confirmed");
  await context.close();
});

test("parâmetro repetido no endereço não derruba as listas", async ({ browser }) => {
  const [boss, u, ws] = await Promise.all([createUser("rep-adm", { staff: "super_admin" }), createUser("rep-dono", { plan: "fleet_pro" }), createWorkshop("rep-oficina")]);
  await createVehicle(u);
  const visit = async (who: typeof boss, paths: string[]) => {
    const { page, context } = await login(browser, who);
    for (const p of paths) await openOk(page, p);
    await context.close();
  };
  await visit(boss, ["/admin/oficinas?q=ab&q=cd&p=1&p=2", "/admin/usuarios?q=a&q=b&p=1&p=2", "/admin/assinaturas?q=a&q=b", "/admin/auditoria?acao=a&acao=b&de=2026-01-01&de=2026-01-02", "/admin/classificados?q=a&q=b", "/admin/moderacao?aba=a&aba=b"]);
  await visit(u, ["/app/historico?q=a&q=b&p=1&p=2", "/app/frota?q=a&q=b", "/app/frota/auditoria?p=1&p=2", "/app/oficinas?q=a&q=b", "/app/manutencoes?veiculo=a&veiculo=b", "/app/relatorios?ano=2025&ano=2026"]);
  await visit(ws.owner, ["/app/oficina/recebimentos?aba=recebidos&aba=b&mes=x", "/app/oficina/pecas?aba=repor&aba=b&q=a&q=b&p=x", "/app/oficina/clientes?q=a&q=b", "/app/oficina/veiculos?q=a&q=b", "/app/oficina/garantias?q=a&q=b"]);
});
