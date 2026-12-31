import { expect, test } from "@playwright/test";
import { addMember, admin, catalogId, clientFor, createUser, createVehicle, day, login, must } from "./support/db";
import { required } from "./support/env";
import { expectNoOverflow, openOk } from "./support/page";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100).replace(/\s/g, " ");

test("1.080 registros: Histórico, Relatórios, CSV, impressão e banco com o mesmo total", async ({ browser }) => {
  test.setTimeout(120_000);
  const N = 1080, year = Number(day().slice(0, 4)) - 1;
  const u = await createUser("milhar");
  const v = await createVehicle(u, { current_km: 200_000 });
  const [oil, brakes] = await Promise.all([catalogId("engine_oil"), catalogId("brake_pads")]);
  const { data: systems } = await admin().from("maintenance_catalog").select("id, system").in("id", [oil, brakes]);
  const brakeSystem = systems!.find((s) => s.id === brakes)!.system as string;
  expect(new Set(systems!.map((s) => s.system)).size).toBe(2);
  const rows = Array.from({ length: N }, (_, i) => ({
    id: crypto.randomUUID(), vehicle_id: v, org_id: u.orgId, title: `Serviço ${i + 1}`, performed_at: `${year}-${String((i % 12) + 1).padStart(2, "0")}-15`, km: 1000 + i,
    performer_type: "self", labor_cost_cents: 100 + i, parts_cost_cents: 7, created_by: u.id,
  }));
  for (let i = 0; i < N; i += 540) {
    const part = rows.slice(i, i + 540);
    expect((await admin().from("maintenance_records").insert(part)).error).toBeNull();
    expect((await admin().from("maintenance_record_items").insert(part.map((r) => ({ record_id: r.id, catalog_id: r.km % 2 ? brakes : oil })))).error).toBeNull();
  }
  // O último é anulado: conta como registro e fica fora da soma.
  expect((await (await clientFor(u)).rpc("void_maintenance_record", { p_record: rows[N - 1].id, p_reason: "teste" })).error).toBeNull();
  const cost = (r: (typeof rows)[number]) => r.labor_cost_cents + r.parts_cost_cents;
  const total = rows.slice(0, N - 1).reduce((a, r) => a + cost(r), 0);
  const braked = rows.slice(0, N - 1).filter((r) => r.km % 2);

  const { page, context } = await login(browser, u, { viewport: { width: 390, height: 844 } });
  const main = page.locator("main");
  await openOk(page, "/app/historico");
  await expect(main).toContainText("1.080 registros (1 anulado, fora do total)");
  await expect(main).toContainText(brl(total));
  await expect(main).toContainText("Mostrando 1 a 50 de 1.080");
  await expectNoOverflow(page);
  const seen = new Set<string>();
  for (const p of [1, 2, 22]) {
    await page.goto(`/app/historico?p=${p}`);
    const titles = await main.locator("ol > li .font-medium.line-through, ol > li a > div:nth-child(2) > div:first-child").allTextContents();
    expect(new Set(titles).size).toBe(p === 22 ? 30 : 50);
    titles.forEach((t) => seen.add(t));
  }
  expect(seen.size).toBe(130);
  await expect(page.getByRole("link", { name: "Próxima" })).toHaveCount(0);
  await openOk(page, "/app/historico?p=999");
  await expect(main).toContainText("Mostrando 1 a 50");
  // O filtro por sistema vale para tudo, e a paginação o mantém.
  await openOk(page, `/app/historico?sistema=${brakeSystem}`);
  await expect(main).toContainText("540 registros (1 anulado");
  await expect(main).toContainText(brl(braked.reduce((a, r) => a + cost(r), 0)));
  await page.getByRole("link", { name: "Próxima" }).click();
  await expect(main).toContainText("Mostrando 51 a 100 de 540");
  await openOk(page, "/app/historico?q=Servi%C3%A7o%201080");
  await expect(main).toContainText("1 registro (1 anulado");

  const csv = (await (await context.request.get("/api/relatorios/historico.csv")).text()).trim().split(/\r?\n/).slice(1).map((l) => l.replace(/"/g, "").split(";"));
  expect(csv).toHaveLength(N);
  const cents = (s: string) => Math.round(Number(s.replace(/\./g, "").replace(",", ".")) * 100);
  expect(csv.filter((c) => !c[11]).reduce((a, c) => a + cents(c[10]), 0)).toBe(total);

  await openOk(page, `/app/relatorios?ano=${year}`);
  await expect(main).toContainText(brl(total));
  await expect(main).toContainText("1.079");
  await openOk(page, `/app/veiculos/${v}/imprimir`);
  await expect(page.getByText(brl(total))).toBeVisible();
  await openOk(page, `/app/veiculos/${v}?aba=despesas`);
  await expect(main).toContainText(brl(total));
  await context.close();
});

test("alertas: um não lido por item, zero depois do serviço e do prazo, e lista paginada", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const u = await createUser("alertas", { plan: "family" });
  const partner = await createUser("alertas-par");
  await addMember(u.orgId, partner, "manager");
  const v = await createVehicle(u, { current_km: 45_000 });
  const api = await clientFor(u);
  const oil = await catalogId("engine_oil");
  await must(api.from("maintenance_intervals").insert({ vehicle_id: v, catalog_id: oil, km_interval: 5000, months_interval: 12, source_type: "user_defined", confidence: "medium", is_active: true, created_by: u.id }).select("id"));
  const record = async (when: string, km: number) => must(api.rpc("record_maintenance", { p_vehicle: v, p_title: "Troca de óleo", p_performed_at: when, p_km: km, p_performer: "self", p_catalog_ids: [oil] }));
  await record(day(-60), 39_000);
  const due = await must(api.from("vehicle_deadlines").insert({ vehicle_id: v, org_id: u.orgId, kind: "licensing", title: "Licenciamento", due_on: day(5) }).select("id").single<{ id: string }>());

  const cron = async () => expect((await request.get("/api/cron/maintenance", { headers: { authorization: `Bearer ${required("CRON_SECRET")}` }, timeout: 90_000 })).status()).toBeLessThan(501);
  const alerts = async (id: string, unread = true) => {
    const q = admin().from("notifications").select("id, dedupe_key, schedule_id, deadline_id").eq("user_id", id).not("item_key", "is", null);
    return must(unread ? q.is("read_at", null) : q);
  };
  await cron();
  const first = await alerts(u.id);
  expect(first).toHaveLength(2);
  // Avisos seguintes do mesmo item, como nos 180 dias de uso.
  const item = first.find((n) => n.schedule_id)!;
  for (let i = 1; i <= 25; i++) {
    expect((await admin().from("notifications").insert({ user_id: u.id, org_id: u.orgId, vehicle_id: v, schedule_id: item.schedule_id, kind: "maintenance_overdue", title: `Vencida ${i}`, body: "x", dedupe_key: item.dedupe_key.replace(/overdue:\d+$/, `overdue:${i}`) })).error).toBeNull();
  }
  expect(await alerts(u.id)).toHaveLength(2);
  expect(await alerts(u.id, false)).toHaveLength(27);
  expect((await alerts(partner.id)).map((n) => n.id).sort()).toEqual((await alerts(partner.id, false)).map((n) => n.id).sort());
  expect(await alerts(partner.id)).toHaveLength(2);

  // Mais de uma página, com a contagem do banco nas abas.
  await must(admin().from("notifications").insert(Array.from({ length: 120 }, (_, i) => ({ user_id: u.id, kind: "system", title: `Aviso ${i}`, body: "x" }))).select("id"));
  const { page, context } = await login(browser, u, { viewport: { width: 390, height: 844 } });
  await openOk(page, "/app/notificacoes");
  await expect(page.locator("main")).toContainText("Mostrando 1 a 50 de 147");
  await expectNoOverflow(page);
  await openOk(page, "/app/notificacoes?p=3");
  await expect(page.locator("main ul.stagger > li")).toHaveCount(47);
  await openOk(page, "/app/notificacoes?aba=manutencao");
  await expect(page.getByRole("link", { name: /^Manutenção\s*1$/ })).toBeVisible();

  // Registrar pela tela resolve para a conta toda; anular devolve só o último aviso, sem enviar nada de novo.
  await page.goto(`/app/veiculos/${v}/registrar`);
  await page.getByText("Troca de óleo do motor", { exact: true }).click();
  await page.locator("#performed_at").fill(day());
  await page.locator("#km").fill("45000");
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page).toHaveURL(/registrado=1/);
  expect((await alerts(u.id)).map((n) => n.deadline_id)).toEqual([due.id]);
  expect((await alerts(partner.id)).map((n) => n.deadline_id)).toEqual([due.id]);
  await cron();
  expect((await alerts(u.id)).filter((n) => n.schedule_id)).toHaveLength(0);
  await page.goto(`/app/veiculos/${v}?aba=historico`);
  await page.getByRole("button", { name: "Anular registro" }).first().click(); // o mais recente vem primeiro
  await page.locator("#reason").fill("Lançado no veículo errado");
  await page.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(page.getByText(/Anulado em .*Lançado no veículo errado/)).toBeVisible();
  const back = async (id: string) => (await alerts(id)).filter((n) => n.schedule_id).map((n) => n.dedupe_key);
  expect(await back(u.id)).toEqual([item.dedupe_key.replace(/overdue:\d+$/, "overdue:25")]);
  expect(await back(partner.id)).toHaveLength(1);
  const sent = async () => (await must(admin().from("notification_deliveries").select("id, notifications!inner(user_id)").eq("notifications.user_id", u.id))).length;
  const before = await sent();
  await cron();
  await cron();
  expect(await back(u.id)).toHaveLength(1);
  expect(await sent()).toBe(before);
  expect(await alerts(u.id, false)).toHaveLength(27);
  expect((await api.rpc("complete_deadline", { p_deadline: due.id, p_next_due: day(370) })).error).toBeNull();
  expect((await alerts(u.id)).filter((n) => n.deadline_id)).toHaveLength(0);
  expect((await alerts(partner.id)).filter((n) => n.deadline_id)).toHaveLength(0);
  await context.close();
});
