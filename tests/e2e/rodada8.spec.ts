import { expect, test } from "@playwright/test";
import { admin, catalogId, clientFor, createUser, createVehicle, login, must } from "./support/db";
import { expectNoOverflow, hydrated } from "./support/page";
import { createWorkshop } from "./support/workshop";

const PHONE = { viewport: { width: 390, height: 844 } };

test("orçamento: remover item pede confirmação, mantém o foco e mostra a recusa", async ({ browser }) => {
  const [ws, customer] = await Promise.all([createWorkshop("remover-item"), createUser("remover-item-cliente")]);
  const vehicle = await createVehicle(customer);
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: customer.id }).select("id"));
  const api = await clientFor(ws.owner);
  const so = (await must(api.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Freios" }))) as string;
  const add = async (description: string) => (await must(api.from("service_order_items").insert({ service_order_id: so, kind: "labor", description, quantity: 1, unit_price_cents: 10000 }).select("id").single<{ id: string }>())).id;
  const [first, second] = [await add("Troca de pastilhas"), await add("Sangria do freio")];
  const count = async () => (await must(admin().from("service_order_items").select("id").eq("service_order_id", so))).length;

  const { page, context } = await login(browser, ws.owner, PHONE);
  await page.goto(`/app/oficina/os/${so}`);
  await hydrated(page);
  // Dois cliques no mesmo instante: o segundo cai no botão ainda parado e não tira o foco de dentro da pergunta.
  // Tudo dentro da página: em máquina lenta, um segundo comando chegaria depois do meio segundo de espera e removeria o item.
  const confirm = page.getByRole("button", { name: "Remover item" });
  await page.getByRole("button", { name: "Remover Troca de pastilhas" }).evaluate(async (opener: HTMLButtonElement) => {
    opener.click();
    const find = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Remover item");
    while (!find()) await new Promise(requestAnimationFrame);
    find()!.focus(); find()!.click();
  });
  await expect(confirm).toBeFocused();
  expect(await count()).toBe(2);
  await expectNoOverflow(page);
  await confirm.click(); // espera o botão ficar liberado
  await expect(page.getByText("Troca de pastilhas")).toHaveCount(0);
  expect(await count()).toBe(1);
  expect((await must(admin().from("service_order_items").select("id").eq("service_order_id", so))).map((i) => i.id)).toEqual([second]);
  expect(first).not.toBe(second);

  // O item some em outra aba: a tela diz o que houve, em vez de parecer que o toque não funcionou.
  await page.getByRole("button", { name: "Remover Sangria do freio" }).click();
  await must(api.from("service_order_items").delete().eq("id", second).select("id"));
  await confirm.click();
  await expect(page.getByText("Este item não está mais no orçamento.")).toBeVisible();
  await context.close();
});

test("moderação: denúncia só é decidida depois da confirmação e não troca a decisão de outra pessoa", async ({ browser }) => {
  const [mod, seller, reporter] = await Promise.all([createUser("mod-r8", { staff: "moderator" }), createUser("vendedor-r8"), createUser("denuncia-r8")]);
  const vehicle = await createVehicle(seller);
  const title = `Anúncio r8 ${seller.id.slice(0, 8)}`;
  const listing = (await must(admin().from("vehicle_listings").insert({ vehicle_id: vehicle, org_id: seller.orgId, seller_id: seller.id, title, price_cents: 5000000, city: "Campinas", state: "SP" }).select("id").single<{ id: string }>())).id;
  const report = (await must(admin().from("listing_reports").insert({ listing_id: listing, reporter_id: reporter.id, kind: "other", reason: "Preço estranho" }).select("id").single<{ id: string }>())).id;
  const status = async () => (await must(admin().from("listing_reports").select("status").eq("id", report).single<{ status: string }>())).status;

  const { page, context } = await login(browser, mod);
  await page.goto("/admin/moderacao?aba=denuncias");
  await hydrated(page);
  const card = page.getByRole("listitem").filter({ hasText: title });
  await card.getByRole("button", { name: "Descartar", exact: true }).click();
  await expect(card.getByText("Descartar esta denúncia?")).toBeVisible();
  expect(await status()).toBe("open");
  await must(admin().from("listing_reports").update({ status: "actioned" }).eq("id", report).select("id"));
  await card.getByRole("button", { name: "Descartar denúncia" }).click();
  await expect(card.getByText(/já foi decidida por outra pessoa/)).toBeVisible();
  expect(await status()).toBe("actioned");

  await page.goto("/admin/moderacao?aba=denuncias&todas=1");
  await hydrated(page);
  await card.getByRole("button", { name: "Reabrir" }).click();
  await expect.poll(status).toBe("open");
  await card.getByRole("button", { name: "Descartar", exact: true }).click();
  await card.getByRole("button", { name: "Descartar denúncia" }).click();
  await expect.poll(status).toBe("dismissed");
  await context.close();
});

test("veículo: toque duplo não exclui documento, e arquivar e reativar perguntam de novo", async ({ browser }) => {
  const u = await createUser("duplo-r8");
  const id = await createVehicle(u);
  const oil = await catalogId("engine_oil");
  const path = `${u.orgId}/${id}/${crypto.randomUUID()}.pdf`;
  await must((await clientFor(u)).from("vehicle_documents").insert({ vehicle_id: id, org_id: u.orgId, doc_type: "insurance", title: "Apólice r8", storage_path: path, mime_type: "application/pdf", size_bytes: 20, uploaded_by: u.id }).select("id"));
  await must(admin().from("maintenance_intervals").insert({ vehicle_id: id, catalog_id: oil, km_interval: 5000, source_type: "user_defined", confidence: "medium", is_active: true, created_by: u.id }).select("id"));
  const docs = async () => (await must(admin().from("vehicle_documents").select("id").eq("vehicle_id", id))).length;
  const { page, context } = await login(browser, u, PHONE);
  await page.goto(`/app/veiculos/${id}?aba=documentos`);
  await hydrated(page);
  await page.getByRole("button", { name: "Excluir", exact: true }).dblclick();
  await page.waitForTimeout(700);
  expect(await docs()).toBe(1);
  await page.getByRole("button", { name: "Excluir definitivamente" }).click();
  await expect.poll(docs).toBe(0);

  const interval = async () => (await must(admin().from("maintenance_intervals").select("is_active").eq("vehicle_id", id).single<{ is_active: boolean }>())).is_active;
  await page.goto(`/app/veiculos/${id}/editar`); // salvar o veículo monta o plano com o intervalo
  await hydrated(page);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${id}$`));
  await page.goto(`/app/veiculos/${id}?aba=manutencoes&item=${oil}`);
  await hydrated(page);
  await page.getByRole("button", { name: "Remover meu intervalo" }).click();
  await page.getByRole("button", { name: "Remover intervalo" }).click();
  await expect.poll(interval).toBe(false);

  const archived = async () => (await must(admin().from("vehicles").select("archived_at").eq("id", id).single<{ archived_at: string | null }>())).archived_at !== null;
  await page.goto(`/app/veiculos/${id}`);
  await hydrated(page);
  await page.getByRole("button", { name: "Arquivar veículo" }).click();
  await page.getByRole("button", { name: "Confirmar arquivamento" }).click();
  await expect(page.getByRole("button", { name: "Reativar veículo" })).toBeVisible();
  expect(await archived()).toBe(true);
  await page.getByRole("button", { name: "Reativar veículo" }).click();
  await page.getByRole("button", { name: "Confirmar reativação" }).click();
  await expect(page.getByRole("button", { name: "Arquivar veículo" })).toBeVisible();
  expect(await archived()).toBe(false);
  await context.close();
});

test("oficina: desativar e reativar serviço pelo mesmo botão", async ({ browser }) => {
  const ws = await createWorkshop("servico-r8");
  const active = async () => (await must(admin().from("workshop_services").select("is_active").eq("workshop_id", ws.id).single<{ is_active: boolean }>())).is_active;
  const { page, context } = await login(browser, ws.owner, PHONE);
  await page.goto("/app/oficina/servicos");
  await hydrated(page);
  await page.getByRole("button", { name: "Desativar" }).click();
  await expect(page.getByRole("button", { name: "Reativar" })).toBeFocused(); // quem usa o teclado continua no lugar
  expect(await active()).toBe(false);
  await page.getByRole("button", { name: "Reativar" }).click();
  await expect(page.getByRole("button", { name: "Desativar" })).toBeVisible();
  expect(await active()).toBe(true);
  await context.close();
});
