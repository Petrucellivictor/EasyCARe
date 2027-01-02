import { expect, test, type Page } from "@playwright/test";
import { admin, clientFor, createUser, createVehicle, login, must, PASSWORD, uniquePlate } from "./support/db";
import { expectNoOverflow, hydrated, watchErrors } from "./support/page";
import { createWorkshop } from "./support/workshop";

const PHONE = { viewport: { width: 390, height: 844 } };

/** Cliente de balcão com uma OS aberta. O link é criado na tela, porque o endereço só aparece ali. */
async function walkIn(p: Page, ws: Awaited<ReturnType<typeof createWorkshop>>, plate: string) {
  const api = await clientFor(ws.owner);
  const vehicle = (await must(api.rpc("register_walk_in", {
    p_ws: ws.id, p_customer: null, p_name: "Paula Prado", p_phone: "11912345678", p_email: null, p_vehicle: { vehicle_type: "car", make_name: "Fiat", model_name: "Uno", plate, current_km: 50000 },
  }))) as string;
  const order = (await must(api.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 50100, p_requested: "Revisão" }))) as string;
  const customer = (await must(admin().from("service_orders").select("customer_id").eq("id", order).single<{ customer_id: string }>())).customer_id;
  await p.goto(`/app/oficina/os/${order}`);
  await hydrated(p);
  await p.getByRole("button", { name: "Criar link para o cliente" }).click();
  const path = new URL((await p.getByTestId("order-link").textContent())!).pathname;
  return { vehicle, order, customer, path };
}

async function answer(p: Page, customer: string, open: string, confirm: string) {
  await p.goto(`/app/oficina/clientes/${customer}`);
  await hydrated(p);
  await p.getByRole("button", { name: open }).click();
  await p.waitForTimeout(600); // o botão de confirmar fica parado meio segundo
  await p.getByRole("button", { name: confirm }).click();
}

test("cliente assume o veículo: entra pelo link, pede, a oficina confirma e a garagem recebe", async ({ browser }) => {
  test.setTimeout(150_000);
  const [ws, person] = await Promise.all([createWorkshop("posse"), createUser("posse-cliente", { name: "Paula Prado" })]);
  const shop = await login(browser, ws.owner, PHONE);
  const errors = watchErrors(shop.page);
  const plate = uniquePlate();
  const o = await walkIn(shop.page, ws, plate);
  const token = o.path.split("/").pop()!;

  // Sem conta aberta: o botão leva para entrar sem levar o link no endereço, e depois volta à mesma OS.
  const visitor = await browser.newContext(PHONE);
  const c = await visitor.newPage();
  await c.goto(o.path);
  await hydrated(c);
  await expect(c.getByRole("heading", { name: "Guarde este veículo na sua garagem" })).toBeVisible();
  await expect(c.getByRole("button", { name: "Pedir à oficina" })).toHaveCount(0);
  await expectNoOverflow(c);
  await c.getByRole("button", { name: "Criar conta" }).click();
  await expect(c).toHaveURL(/\/cadastro\?next=%2Fos%2Fvoltar$/);
  await c.getByRole("link", { name: "Entrar", exact: true }).last().click();
  await expect(c).toHaveURL(/\/entrar\?next=%2Fos%2Fvoltar$/);
  expect(c.url()).not.toContain(token);
  await hydrated(c);
  await c.locator('input[name="email"]').fill(person.email);
  await c.locator('input[name="password"]').fill(PASSWORD);
  await c.locator('form button[type="submit"]').click();
  await expect(c).toHaveURL(new RegExp(`${o.path}$`));
  await hydrated(c);
  await c.getByRole("button", { name: "Pedir à oficina" }).click();
  await expect(c.getByText(/Pedido enviado\. A oficina vai conferir/)).toBeVisible();
  await expectNoOverflow(c);

  // A oficina vê quem pediu e confirma.
  const p = shop.page;
  const note = await must(admin().from("notifications").select("link").eq("user_id", ws.owner.id).ilike("title", "%levar o veículo%").single<{ link: string }>());
  expect(note.link).toBe(`/app/oficina/clientes/${o.customer}`);
  await p.goto("/app/oficina/clientes");
  await expect(p.getByText("Pediu os veículos na própria conta")).toBeVisible();
  await p.goto(note.link);
  await expect(p.getByText(person.email)).toBeVisible();
  await expectNoOverflow(p);
  await answer(p, o.customer, "Confirmar o pedido", "Passar os veículos");
  await expect(p.getByText("Veículos passados para a conta do cliente.")).toBeVisible({ timeout: 30_000 });
  // O endereço antigo da ficha volta para a lista, e a OS continua na oficina como cliente do app.
  await p.goto(note.link);
  await expect(p).toHaveURL(/\/app\/oficina\/clientes$/);
  await p.goto(`/app/oficina/os/${o.order}`);
  await expect(p.getByText("Não usa o app")).toHaveCount(0);
  await expect(p.getByRole("heading", { name: "Link para o cliente" })).toHaveCount(0);

  // Na conta do cliente: o link leva à OS, e o veículo está na garagem com plano calculado.
  await c.goto(o.path);
  await expect(c.getByRole("heading", { name: "O veículo está na sua garagem" })).toBeVisible();
  await c.getByRole("link", { name: "Abrir a ordem de serviço" }).click();
  await expect(c).toHaveURL(new RegExp(`/app/agendamentos/os/${o.order}$`));
  await c.goto(`/app/veiculos/${o.vehicle}`);
  await expect(c.getByText(plate.slice(0, 3)).filter({ visible: true }).first()).toBeVisible();
  expect((await must(admin().from("vehicles").select("org_id").eq("id", o.vehicle).single<{ org_id: string }>())).org_id).toBe(person.orgId);
  expect((await must(admin().from("maintenance_schedules").select("id").eq("vehicle_id", o.vehicle))).length).toBeGreaterThan(0);
  expect((await must(admin().from("notifications").select("title").eq("user_id", person.id))).map((n) => n.title)).toContain("O veículo está na sua garagem");

  // Para quem não é o dono, é só um link encerrado.
  const stranger = await browser.newContext(PHONE);
  const s = await stranger.newPage();
  await s.goto(o.path);
  await expect(s.getByRole("heading", { name: "Este link foi encerrado" })).toBeVisible();
  expect(errors).toEqual([]);
  await Promise.all([stranger.close(), visitor.close(), shop.context.close()]);
});

test("pedido recusado e conta sem espaço: nada muda e cada lado sabe o porquê", async ({ browser }) => {
  test.setTimeout(150_000);
  const [ws, other, full] = await Promise.all([createWorkshop("posse-nao"), createUser("posse-estranho"), createUser("posse-cheia")]);
  await Promise.all([createVehicle(full), createVehicle(full)]); // o plano Gratuito vai até 2
  const shop = await login(browser, ws.owner, PHONE);
  const p = shop.page;
  const o = await walkIn(p, ws, uniquePlate());

  const a = await login(browser, other, PHONE);
  await a.page.goto(o.path);
  await hydrated(a.page);
  await a.page.getByRole("button", { name: "Pedir à oficina" }).click();
  await expect(a.page.getByText(/Pedido enviado\. A oficina vai conferir/)).toBeVisible();
  const b = await login(browser, full, PHONE);
  await b.page.goto(o.path);
  await expect(b.page.getByText(/Outra conta já pediu este veículo/)).toBeVisible();

  await answer(p, o.customer, "Recusar o pedido", "Recusar pedido");
  await expect(p.getByRole("heading", { name: "Pedido para levar os veículos" })).toHaveCount(0);
  await a.page.reload();
  await expect(a.page.getByText(/A oficina não confirmou o seu pedido/)).toBeVisible();
  await expect(a.page.getByRole("button", { name: "Pedir de novo" })).toBeVisible();

  await b.page.reload();
  await hydrated(b.page);
  await b.page.getByRole("button", { name: "Pedir à oficina" }).click();
  await expect(b.page.getByText(/Pedido enviado\. A oficina vai conferir/)).toBeVisible();
  await answer(p, o.customer, "Confirmar o pedido", "Passar os veículos");
  await expect(p.getByText(/O plano do cliente não tem espaço/)).toBeVisible();
  expect((await must(admin().from("vehicles").select("org_id").eq("id", o.vehicle).single<{ org_id: string }>())).org_id).not.toBe(full.orgId);
  expect((await must(admin().from("notifications").select("title").eq("user_id", full.id))).map((n) => n.title)).toContainEqual(expect.stringMatching(/^Falta um passo/));
  await Promise.all([a.context.close(), b.context.close(), shop.context.close()]);
});
