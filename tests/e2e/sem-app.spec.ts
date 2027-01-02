import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { admin, catalogId, createUser, createVehicle, clientFor, login, must, uniquePlate } from "./support/db";
import { expectNoOverflow, hydrated, PDF, PNG, watchErrors } from "./support/page";
import { createWorkshop } from "./support/workshop";

test("cliente sem o app: cadastro, OS, link, aprovação, arquivo e entrega", async ({ browser }) => {
  test.setTimeout(150_000);
  const ws = await createWorkshop("balcao");
  const shop = await login(browser, ws.owner, { viewport: { width: 390, height: 844 } });
  const errors = watchErrors(shop.page);
  const p = shop.page;
  const plate = uniquePlate();

  await p.goto("/app/oficina/clientes/novo");
  await hydrated(p);
  await p.getByLabel(/Nome do cliente/).fill("Maria Souza");
  await p.getByLabel("Telefone / WhatsApp").pressSequentially("11912345678");
  await expect(p.getByLabel("Telefone / WhatsApp")).toHaveValue("(11) 91234-5678");
  await p.getByLabel("Placa").fill("XX");
  await p.getByLabel(/^Marca/).fill("Fiat");
  await p.getByLabel(/^Modelo/).fill("Uno");
  await p.getByLabel(/Quilometragem atual/).fill("50000");
  await p.getByLabel(/O cliente sabe/).check();
  await expectNoOverflow(p);
  await p.getByRole("button", { name: "Salvar e abrir OS" }).click();
  // O erro aparece no campo e nada do que foi digitado se perde.
  await expect(p.getByText(/Placa inválida/)).toBeVisible();
  await expect(p.getByLabel(/Nome do cliente/)).toHaveValue("Maria Souza");
  await p.getByLabel("Placa").fill(plate);
  await p.getByRole("button", { name: "Salvar e abrir OS" }).click();

  await expect(p.getByRole("heading", { name: "Abrir ordem de serviço" })).toBeVisible();
  await expect(p.locator("#vehicle_id option:checked")).toContainText("Fiat Uno");
  await p.locator("#entry_km").fill("50100");
  await p.getByRole("button", { name: "Abrir OS" }).click();
  await expect(p.getByText("Não usa o app")).toBeVisible();
  await expect(p.getByRole("heading", { name: "Link para o cliente" })).toBeVisible();
  const so = new URL(p.url()).pathname.split("/").pop()!;
  const api = await clientFor(ws.owner);
  await must(api.from("service_order_items").insert([
    { service_order_id: so, kind: "part", description: "Pastilhas de freio", unit_price_cents: 20000, catalog_id: await catalogId("brake_pads") },
    { service_order_id: so, kind: "labor", description: "Polimento", unit_price_cents: 30000 }]).select("id"));
  await must(api.from("service_orders").update({ status: "awaiting_approval" }).eq("id", so).select("id"));

  // Arquivos: um visível e um interno.
  await p.reload();
  await hydrated(p);
  await p.getByText("Adicionar arquivos", { exact: true }).click();
  await p.locator("#file-note").fill("Pastilha gasta");
  await p.locator('#arquivos input[type="file"][accept*="heic"]').setInputFiles(PNG);
  await expect(p.getByAltText("Prévia da foto 1")).toBeVisible();
  await p.getByRole("button", { name: "Guardar arquivos" }).click();
  await expect(p.getByText("Arquivo guardado.")).toBeVisible({ timeout: 30_000 });
  await p.locator("#file-kind").selectOption("report");
  await p.locator("#file-docs").setInputFiles({ ...PDF, name: "interno.pdf" });
  await p.getByLabel("O cliente pode ver").uncheck();
  await p.getByRole("button", { name: "Guardar arquivos" }).click();
  await expect(p.getByText("Só a oficina vê")).toBeVisible({ timeout: 30_000 });

  await p.getByRole("button", { name: "Criar link para o cliente" }).click();
  const link = (await p.getByTestId("order-link").textContent())!;
  const wa = await p.getByRole("link", { name: "Abrir no WhatsApp" }).getAttribute("href");
  expect(wa).toMatch(/^https:\/\/wa\.me\/5511912345678\?text=/);
  expect(decodeURIComponent(wa!)).toContain(link);
  await expectNoOverflow(p);

  // A oficina logada vê a página, sem poder responder no lugar do cliente.
  const path = new URL(link).pathname;
  await p.goto(path);
  await expect(p.getByText("Você está na conta da oficina.")).toBeVisible();
  await expect(p.getByRole("button", { name: "Enviar resposta" })).toHaveCount(0);

  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const c = await visitor.newPage();
  const visitorErrors = watchErrors(c);
  await c.goto(path);
  await hydrated(c);
  await expect(c.getByRole("heading", { name: /Ordem de serviço/ })).toBeVisible();
  for (const secret of [plate, "Maria Souza", "91234-5678", "interno.pdf"]) await expect(c.locator("main")).not.toContainText(secret);
  await expect(c.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expectNoOverflow(c);
  const file = await visitor.request.get((await c.getByRole("link", { name: "Abrir Pastilha gasta" }).getAttribute("href"))!);
  expect(file.status()).toBe(200);
  const hidden = await must(admin().from("service_order_files").select("id").eq("service_order_id", so).eq("visible_to_customer", false).single<{ id: string }>());
  expect((await visitor.request.get(`${path}/arquivo/${hidden.id}`)).status()).toBe(404);

  // O desenho acompanha a escolha: só os itens do catálogo acendem peças.
  await expect(c.getByText("Acesas no desenho: Freios")).toBeVisible();
  await c.getByLabel("Aprovar Pastilhas de freio").uncheck();
  await expect(c.getByText("Nada do que está marcado aparece no desenho.")).toBeVisible();
  // Uma dúvida mantém o orçamento aberto e devolve as caixas marcadas: o desenho volta junto.
  await c.locator("#decision").selectOption("clarify");
  await c.locator("#signer").fill("Maria");
  await c.locator("#note").fill("Qual é a marca?");
  await c.getByRole("button", { name: "Enviar resposta" }).click();
  await expect(c.getByText("Qual é a marca?")).toBeVisible();
  await expect(c.getByLabel("Aprovar Pastilhas de freio")).toBeChecked();
  await c.getByLabel("Aprovar Polimento").uncheck();
  await expect(c.getByText("Acesas no desenho: Freios")).toBeVisible();
  await c.locator("#signer").fill("Maria");
  await c.getByRole("button", { name: "Enviar resposta" }).click();
  await expect(c.getByText(/pelo link, por Maria/)).toHaveCount(2); // a dúvida e a aprovação
  await expect(c.getByRole("button", { name: "Enviar resposta" })).toHaveCount(0);
  expect(await must(admin().from("service_order_items").select("description, approval_status").eq("service_order_id", so).order("description"))).toEqual([
    { description: "Pastilhas de freio", approval_status: "approved" }, { description: "Polimento", approval_status: "rejected" }]);
  expect((await must(admin().from("notifications").select("title").eq("user_id", ws.owner.id))).map((n) => n.title)).toContainEqual(expect.stringMatching(/Orçamento da OS \d+ aprovado/));

  // De volta à oficina: a origem da resposta aparece, e um item novo pode ser registrado por telefone.
  await must(api.from("service_order_items").insert({ service_order_id: so, kind: "labor", description: "Fluido de freio", unit_price_cents: 5000 }).select("id"));
  await p.goto(`/app/oficina/os/${so}`);
  await hydrated(p);
  await expect(p.getByText(/pelo link, por Maria/)).toHaveCount(2);
  await expect(p.getByText(/Aberto \d vez/)).toBeVisible();
  await p.getByText("Registrar resposta dada por telefone ou no balcão").click();
  await p.locator("#cliente-link").getByLabel(/Fluido de freio/).check();
  await p.locator("#ra-note").fill("por telefone, às 15h");
  await p.getByRole("button", { name: "Registrar resposta" }).click();
  await expect(p.getByText(/registrado pela oficina/)).toBeVisible();

  // Encerrar o link fecha a página e o arquivo.
  await p.getByRole("button", { name: "Encerrar links" }).click();
  await p.waitForTimeout(600); // o botão de confirmar fica parado meio segundo
  await p.getByRole("button", { name: "Encerrar", exact: true }).click();
  await expect(p.getByText(/link ativo|links ativos/)).toHaveCount(0);
  await c.goto(path);
  await expect(c.getByRole("heading", { name: "Este link foi encerrado" })).toBeVisible();
  expect(errors).toEqual([]);
  expect(visitorErrors).toEqual([]);

  // Com a OS encerrada, o responsável remove os dados do cliente.
  await must(api.from("service_orders").update({ status: "canceled" }).eq("id", so).select("id"));
  await p.goto("/app/oficina/clientes");
  await p.getByRole("link", { name: "Maria Souza" }).click();
  await hydrated(p);
  await p.getByRole("button", { name: "Remover dados" }).click();
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: "Remover agora" }).click();
  await expect(p.getByText("Dados do cliente removidos.")).toBeVisible();
  await expect(p.getByText("Maria Souza")).toHaveCount(0);
  await Promise.all([visitor.close(), shop.context.close()]);
});

test("cliente sem o app: horário marcado pela oficina e correção do cadastro", async ({ browser }) => {
  const ws = await createWorkshop("telefone");
  const { page: p, context } = await login(browser, ws.owner, { viewport: { width: 390, height: 844 } });
  await p.goto("/app/oficina/agenda");
  await p.getByRole("link", { name: "Marcar horário" }).click();
  await p.getByRole("link", { name: "Cadastrar cliente" }).click();
  await hydrated(p);
  await p.getByLabel(/Nome do cliente/).fill("João Lima");
  await p.getByLabel(/^Tipo/).selectOption("jetski");
  await expect(p.getByLabel("Placa")).toHaveCount(0);
  await p.getByLabel("Inscrição").fill("401-abc99");
  await p.getByLabel(/^Marca/).fill("Yamaha");
  await p.getByLabel(/^Modelo/).fill("VX");
  await p.getByLabel(/Horas de motor atuais/).fill("80");
  await p.getByLabel(/O cliente sabe/).check();
  await p.getByRole("button", { name: "Salvar e marcar horário" }).click();
  await expect(p.getByText("João Lima")).toBeVisible();
  await hydrated(p);
  await p.getByText("Troca de óleo", { exact: true }).click();
  await p.getByRole("group", { name: "Escolha o horário" }).getByRole("button").last().click();
  await expectNoOverflow(p);
  await p.getByRole("button", { name: "Marcar horário" }).click();
  await expect(p.getByText("Horário marcado e confirmado.")).toBeVisible();
  await expect(p.getByText("João Lima, sem o app")).toBeVisible();
  await expect(p.getByRole("button", { name: "Conversar com o cliente" })).toHaveCount(0);
  const notes = await must(admin().from("notifications").select("id").eq("user_id", ws.owner.id).ilike("title", "%gendamento%"));
  expect(notes).toEqual([]);

  await p.goto("/app/oficina/agenda/novo?q=joão");
  await p.getByRole("link", { name: /Yamaha VX/ }).click();
  await expect(p.getByRole("button", { name: "Marcar horário" })).toBeVisible();

  await p.goto("/app/oficina/clientes");
  await p.getByRole("link", { name: "João Lima" }).click();
  await hydrated(p);
  await p.getByLabel(/Nome do cliente/).fill("João de Lima");
  await p.getByRole("button", { name: "Salvar contato" }).click();
  await expect(p.getByText("Dados salvos.")).toBeVisible();
  await expect(p.getByRole("heading", { name: "João de Lima" })).toBeVisible();
  // Com horário marcado, a remoção é recusada com o motivo.
  await p.getByRole("button", { name: "Remover dados" }).click();
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: "Remover agora" }).click();
  await expect(p.getByText(/Há uma OS aberta ou um horário marcado/)).toBeVisible();
  await context.close();
});

test("cliente do app: vê só os arquivos liberados e continua decidindo pela conta", async ({ browser }) => {
  const [ws, person] = await Promise.all([createWorkshop("arquivos"), createUser("arquivos-cliente")]);
  const vehicle = await createVehicle(person);
  const [api, shop] = await Promise.all([clientFor(person), clientFor(ws.owner)]);
  await must(api.from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "history", granted_by: person.id }).select("id"));
  const so = (await must(shop.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Revisão" }))) as string;
  const staff = await login(browser, ws.owner);
  await staff.page.goto(`/app/oficina/os/${so}`);
  await hydrated(staff.page);
  await expect(staff.page.getByRole("heading", { name: "Link para o cliente" })).toHaveCount(0);
  await staff.page.getByText("Adicionar arquivos", { exact: true }).click();
  await staff.page.locator("#file-kind").selectOption("invoice");
  await staff.page.locator("#file-note").fill("Nota da peça");
  await staff.page.locator("#file-docs").setInputFiles({ ...PDF, name: "nota.pdf" });
  await staff.page.getByLabel("O cliente pode ver").uncheck();
  await staff.page.getByRole("button", { name: "Guardar arquivos" }).click();
  await expect(staff.page.getByText("Só a oficina vê")).toBeVisible({ timeout: 30_000 });

  const mine = await login(browser, person);
  await mine.page.goto(`/app/agendamentos/os/${so}`);
  await expect(mine.page.getByText("Nota da peça")).toHaveCount(0);
  // Sem registro de pagamento, a página não fala disso; com registro, mostra só o que vale.
  await expect(mine.page.getByRole("heading", { name: "Pagamento" })).toHaveCount(0);
  await must(admin().from("service_order_payments").insert({ service_order_id: so, workshop_id: ws.id, amount_cents: 5000, method: "pix", paid_on: new Date().toISOString().slice(0, 10), request_key: randomUUID() }).select("id"));
  await staff.page.getByRole("button", { name: "Mostrar ao cliente Nota da peça" }).click();
  await staff.page.waitForTimeout(600);
  await staff.page.getByRole("button", { name: "Mostrar", exact: true }).click();
  await expect(staff.page.getByText("Só a oficina vê")).toHaveCount(0);
  await mine.page.reload();
  await expect(mine.page.getByLabel("Pagamentos registrados").getByText(/Pix/)).toBeVisible();
  const copy = (await (await mine.context.request.get("/api/me/export")).json()) as { service_order_payments: { service_order_id: string }[] };
  expect(copy.service_order_payments.map((x) => x.service_order_id)).toEqual([so]);
  const href = await mine.page.getByRole("link", { name: "Abrir Nota da peça" }).getAttribute("href");
  expect((await mine.context.request.get(href!)).status()).toBe(200);
  await Promise.all([staff.context.close(), mine.context.close()]);
});
