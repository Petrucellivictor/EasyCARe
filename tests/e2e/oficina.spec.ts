import { expect, test, type Page } from "@playwright/test";
import { addMember, admin, catalogId, clientFor, createUser, createVehicle, day, login, must } from "./support/db";
import { expectNoOverflow, PNG } from "./support/page";
import { createWorkshop } from "./support/workshop";

async function pickSlot(page: Page) {
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Enviar pedido" }) });
  await expect(form.getByText("Buscando horários…")).toHaveCount(0);
  await form.getByRole("group", { name: "Escolha o dia" }).getByRole("button", { disabled: false }).nth(1).click();
  await form.getByRole("button", { name: /^\d{2}:\d{2}$/ }).nth(2).click();
}

test("oficina se cadastra, fica fora da busca e entra depois da aprovação", async ({ browser }) => {
  const [owner, boss, customer] = await Promise.all([createUser("of-dona"), createUser("of-admin", { staff: "admin" }), createUser("of-cliente")]);
  const name = `Mecânica ${owner.id.slice(0, 8)}`;
  const a = await login(browser, owner);
  await a.page.goto("/app/oficina/cadastro");
  await a.page.locator("#name").fill(name);
  await a.page.locator("#cnpj").fill("123");
  await a.page.locator("#city").fill("Campinas");
  await a.page.locator("#state").fill("sp");
  await a.page.getByLabel("Carro", { exact: true }).check();
  await a.page.getByRole("button", { name: "Enviar cadastro para análise" }).click();
  await expect(a.page.getByText("CNPJ deve ter 14 dígitos.")).toBeVisible();
  await expect(a.page.getByLabel("Carro", { exact: true })).toBeChecked();
  await a.page.locator("#cnpj").fill("");
  await a.page.getByRole("button", { name: "Enviar cadastro para análise" }).click();
  await expect(a.page).toHaveURL(/\/app\/oficina\?nova=1/);
  const { id } = await must(admin().from("workshops").select("id, status").eq("name", name).single<{ id: string; status: string }>());

  // A própria oficina não consegue se aprovar.
  await (await clientFor(owner)).from("workshops").update({ status: "approved" }).eq("id", id);
  expect(await must(admin().from("workshops").select("status").eq("id", id).single())).toEqual({ status: "pending" });

  const c = await login(browser, customer);
  expect((await c.page.goto(`/app/oficinas/${id}`))?.status()).toBe(404);
  const b = await login(browser, boss);
  await b.page.goto(`/admin/oficinas?q=${encodeURIComponent(name)}`);
  await b.page.getByRole("button", { name: "Aprovar" }).and(b.page.locator(`form:has(input[value="${id}"]) button`)).click();
  await expect(b.page.locator(`input[value="${id}"]`)).toHaveCount(0);
  expect((await c.page.goto(`/app/oficinas/${id}`))?.status()).toBe(200);
  await c.page.goto(`/app/oficinas?q=${encodeURIComponent(name)}`);
  await expect(c.page.getByText(name).first()).toBeVisible();
  for (const x of [a, b, c]) await x.context.close();
});

test("suspender oficina pede motivo, avisa quem tem atendimento e não cancela nada", async ({ browser }) => {
  const [ws, booked, withOrder, boss] = await Promise.all([createWorkshop("alvara"), createUser("susp-hora"), createUser("susp-os"), createUser("susp-adm", { staff: "admin" })]);
  const [v1, v2] = await Promise.all([createVehicle(booked), createVehicle(withOrder)]);
  const start = new Date(Date.now() + 3 * 86_400_000); start.setUTCMinutes(0, 0, 0);
  const appt = await must((await clientFor(booked)).from("appointments").insert({ vehicle_id: v1, org_id: booked.orgId, workshop_id: ws.id, requested_by: booked.id, requested_start: start.toISOString() }).select("id").single<{ id: string }>());
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: v2, workshop_id: ws.id, scope: "basic", granted_by: withOrder.id }).select("id"));
  const so = (await must((await clientFor(ws.owner)).rpc("open_service_order", { p_ws: ws.id, p_vehicle: v2, p_appointment: null, p_entry_km: 40000, p_requested: "Revisão" }))) as string;

  const a = await login(browser, boss, { viewport: { width: 390, height: 844 } });
  const status = () => must(admin().from("workshops").select("status").eq("id", ws.id).single());
  await a.page.goto("/admin/oficinas?status=approved");
  const box = a.page.locator("details").filter({ has: a.page.locator(`input[value="${ws.id}"]`) });
  await box.locator("summary").click();
  await box.locator("textarea").fill("    x");
  await box.getByRole("button", { name: "Confirmar suspensão" }).click();
  await expect(box.getByText("Informe o motivo (mínimo 5 caracteres).")).toBeVisible();
  await box.locator("textarea").fill("Alvará XPTO vencido");
  await box.getByRole("button", { name: "Confirmar suspensão" }).click();
  await expect(box.getByText(/Marque a confirmação/)).toBeVisible();
  await expect(box.locator("textarea")).toHaveValue("Alvará XPTO vencido");
  expect(await status()).toEqual({ status: "approved" });
  await expectNoOverflow(a.page);
  await box.getByRole("checkbox").check();
  await box.getByRole("button", { name: "Confirmar suspensão" }).click();
  await expect(a.page.getByText(/Oficina suspensa e avisada\..*2 pessoas de contas clientes foram avisadas/)).toBeVisible();
  expect(await status()).toEqual({ status: "suspended" });
  expect(await must(admin().from("audit_logs").select("actor_id, metadata").eq("action", "workshop.suspended").eq("entity_id", ws.id))).toEqual([{ actor_id: boss.id, metadata: { reason: "Alvará XPTO vencido", customers_notified: 2 } }]);
  expect(await must(admin().from("appointments").select("status").eq("id", appt.id).single())).toEqual({ status: "requested" });

  const b = await login(browser, booked, { viewport: { width: 390, height: 844 } });
  await b.page.goto("/app/notificacoes");
  await expect(b.page.getByText(`Oficina suspensa: ${ws.name}`)).toBeVisible();
  await b.page.goto("/app/agendamentos");
  await expect(b.page.getByText(ws.name).first()).toBeVisible();
  await expect(b.page.getByText(/Oficina suspensa pela equipe EasyCARe\. Seu horário não foi cancelado/)).toBeVisible();
  await expect(b.page.getByText("XPTO")).toHaveCount(0);
  await expectNoOverflow(b.page);
  const o = await login(browser, withOrder);
  await o.page.goto(`/app/agendamentos/os/${so}`);
  await expect(o.page.getByText(/Oficina suspensa pela equipe EasyCARe\. Esta ordem de serviço continua aberta/)).toBeVisible();

  await a.page.goto("/admin/oficinas?status=suspended");
  await a.page.locator("form").filter({ has: a.page.locator(`input[value="${ws.id}"]`) }).getByRole("button", { name: "Reativar" }).click();
  await expect(a.page.getByText("Oficina aprovada e avisada.")).toBeVisible();
  const titles = (await must(admin().from("notifications").select("title").eq("user_id", ws.owner.id).order("created_at"))).map((n) => n.title);
  expect(titles).toEqual(["Oficina suspensa", "Oficina reativada"]);
  await b.page.reload();
  await expect(b.page.getByText(/Oficina suspensa/)).toHaveCount(0);
  for (const x of [a, b, o]) await x.context.close();
});

test("do pedido de horário à avaliação, com aprovação parcial do orçamento", async ({ browser }) => {
  test.setTimeout(120_000);
  const [{ owner, id, name }, customer] = await Promise.all([createWorkshop("os"), createUser("os-cliente", { name: "Paula Cliente" })]);
  const vehicle = await createVehicle(customer, { make_name: "Hyundai", model_name: "HB20", current_km: 52000 });
  const c = await login(browser, customer);
  const w = await login(browser, owner);

  // Cliente pede horário
  await c.page.goto(`/app/oficinas/${id}`);
  await c.page.getByRole("checkbox", { name: /Troca de óleo/ }).check();
  await pickSlot(c.page);
  await c.page.locator("#description").fill("Barulho ao frear");
  await c.page.getByRole("button", { name: "Enviar pedido" }).click();
  await expect(c.page.getByText("Pedido enviado.")).toBeVisible();

  // Oficina confirma e abre a OS
  await w.page.goto("/app/oficina/solicitacoes");
  await expect(w.page.getByText("Barulho ao frear")).toBeVisible();
  await w.page.getByRole("button", { name: "Confirmar horário" }).click();
  await expect(w.page.getByText("Barulho ao frear")).toHaveCount(0);
  await w.page.goto("/app/oficina/agenda");
  await w.page.getByRole("link", { name: "Receber veículo e abrir OS" }).click();
  await w.page.locator("#entry_km").fill("52.100");
  await w.page.getByRole("button", { name: "Abrir OS" }).click();
  await expect(w.page).toHaveURL(/\/app\/oficina\/os\/[0-9a-f-]{36}$/);
  const so = w.page.url().split("/").pop()!;

  // Orçamento com dois itens
  const addItem = async (description: string, price: string, catalog?: string) => {
    const box = w.page.locator("details").filter({ hasText: "Adicionar item" });
    if (!(await box.evaluate((d) => (d as HTMLDetailsElement).open))) await box.locator("summary").click();
    if (catalog) {
      await box.locator("#requested_key").selectOption({ index: 1 }); // o serviço que o cliente pediu
      await box.locator("#catalog_id").selectOption(catalog);
    }
    await box.locator("#description").fill(description);
    await box.locator("#unit_price").fill(price);
    await box.getByRole("button", { name: "Adicionar ao orçamento" }).click();
    await expect(w.page.getByRole("cell", { name: new RegExp(description) }).first()).toBeVisible();
    await expect(box.locator("#description")).toHaveValue(""); // o formulário se limpa antes do próximo item
  };
  await addItem("Óleo 5W30", "180,00", await catalogId("engine_oil"));
  await addItem("Limpeza de bicos", "350,00");
  const setStatus = async (value: string, label: string) => {
    await w.page.locator("#status").selectOption(value);
    await w.page.getByRole("button", { name: "Atualizar status" }).click();
    await expect(w.page.locator("h1").locator("..").locator("..").getByText(label, { exact: true })).toBeVisible();
    await w.page.reload(); // o formulário volta ao padrão após salvar; recarregar evita disputar com isso
  };
  await setStatus("awaiting_approval", "Aguardando aprovação");

  // Sem aprovação ninguém executa
  await w.page.locator("#status").selectOption("in_service");
  await w.page.getByRole("button", { name: "Atualizar status" }).click();
  await expect(w.page.getByText("Nenhum serviço pode ser executado sem aprovação.")).toBeVisible();

  // Cliente aprova só um item
  await c.page.goto(`/app/agendamentos/os/${so}`);
  await expect(c.page.getByRole("row", { name: /Óleo 5W30/ })).toContainText("Conta como: Troca de óleo do motor no plano");
  await expect(c.page.getByRole("row", { name: /Limpeza de bicos/ })).not.toContainText("Conta como");
  await c.page.getByRole("checkbox", { name: "Aprovar Limpeza de bicos" }).uncheck();
  await c.page.getByRole("button", { name: "Enviar decisão" }).click();
  await expect(c.page.getByRole("row", { name: /Limpeza de bicos/ })).toContainText("Não aprovado");
  const items = await must(admin().from("service_order_items").select("description, approval_status").eq("service_order_id", so).order("description"));
  expect(items).toEqual([{ description: "Limpeza de bicos", approval_status: "rejected" }, { description: "Óleo 5W30", approval_status: "approved" }]);

  // Checklist de entrada com foto e assinatura do cliente
  await w.page.reload();
  await w.page.getByText("Preencher checklist").first().click();
  const checklist = w.page.locator("form").filter({ has: w.page.locator('input[name="kind"][value="check_in"]') });
  await checklist.locator("#fuel-check_in").fill("50");
  await checklist.getByLabel("Teto e capô", { exact: true }).selectOption("damaged");
  await checklist.locator('input[type="file"][name="p:Externo::0"]').setInputFiles(PNG);
  await checklist.getByRole("button", { name: "Salvar checklist" }).click();
  await expect(w.page.getByText("Editar checklist")).toBeVisible();

  await c.page.reload();
  const canvas = c.page.getByRole("img", { name: /Área para assinar/ });
  await canvas.hover();
  const box = (await canvas.boundingBox())!;
  await c.page.mouse.move(box.x + 30, box.y + 60);
  await c.page.mouse.down();
  for (let i = 1; i <= 14; i++) await c.page.mouse.move(box.x + 30 + i * 12, box.y + 60 + (i % 2 ? 25 : -20));
  await c.page.mouse.up();
  await c.page.getByRole("button", { name: "Assinar e confirmar" }).click();
  await expect(canvas).toHaveCount(0);
  const ck = await must(admin().from("checklists").select("customer_confirmed_by, checklist_items(label, status)").eq("service_order_id", so).single<{ customer_confirmed_by: string; checklist_items: { label: string; status: string }[] }>());
  expect(ck.customer_confirmed_by).toBe(customer.id);
  expect(ck.checklist_items.find((i) => i.label === "Teto e capô")?.status).toBe("damaged");

  // Execução e entrega
  await w.page.reload();
  await expect(w.page.getByText("Editar checklist")).toHaveCount(0);
  await setStatus("in_service", "Em execução");
  await setStatus("completed", "Serviço concluído");
  await w.page.locator("#exit_km").fill("52110");
  await w.page.getByRole("button", { name: "Confirmar entrega" }).click();
  await expect(w.page.getByText("OS encerrada.")).toBeVisible();

  // Histórico recebeu só o aprovado, com o valor certo e o novo km
  const record = await must(admin().from("maintenance_records").select("total_cost_cents, km, performer_type").eq("service_order_id", so).single());
  expect(record).toEqual({ total_cost_cents: 18000, km: 52110, performer_type: "workshop" });
  await c.page.goto(`/app/veiculos/${vehicle}?aba=historico`);
  await expect(c.page.getByText(name).first()).toBeVisible();

  // Avaliação, uma vez
  await c.page.goto(`/app/agendamentos/os/${so}`);
  await c.page.getByText("4★").click();
  await c.page.locator("#comment").fill("Atendimento rápido e claro.");
  await c.page.getByRole("button", { name: "Enviar avaliação" }).click();
  await expect(c.page.getByText("Sua nota: ★★★★")).toBeVisible();
  await c.page.goto(`/app/oficinas/${id}`);
  await expect(c.page.getByText("Atendimento rápido e claro.")).toBeVisible();
  const again = await (await clientFor(customer)).from("reviews").insert({ workshop_id: id, author_id: customer.id, service_order_id: so, rating: 1 });
  expect(again.error).toBeTruthy();
  await c.context.close(); await w.context.close();
});

test("serviço pedido e aprovado reinicia o plano; recusado não; sem vínculo pede confirmação", async ({ browser }) => {
  test.setTimeout(120_000);
  const [ws, customer, oil, tires, brakes] = await Promise.all([createWorkshop("plano"), createUser("plano-cli"), catalogId("engine_oil"), catalogId("tire_replacement"), catalogId("brake_pads")]);
  const vehicle = await createVehicle(customer, { current_km: 60000 });
  // Óleo e pastilhas vencidos: feitos aos 40.000 km, a cada 10.000 km.
  const old = await must(admin().from("maintenance_records").insert({ vehicle_id: vehicle, org_id: customer.orgId, created_by: customer.id, title: "Revisão", performed_at: day(-300), km: 40000, performer_type: "self" }).select("id").single<{ id: string }>());
  await must(admin().from("maintenance_record_items").insert([oil, brakes].map((catalog_id) => ({ record_id: old.id, catalog_id }))).select("record_id"));
  await must(admin().from("maintenance_intervals").insert([oil, brakes].map((catalog_id) => ({ vehicle_id: vehicle, catalog_id, km_interval: 10000, source_type: "user_defined", confidence: "medium" }))).select("id"));
  // Um serviço ligado ao plano e outro que a oficina não ligou, mais dois itens do plano pedidos direto.
  const services = await must(admin().from("workshop_services").insert([
    { workshop_id: ws.id, name: "Óleo e filtro", duration_minutes: 30, catalog_id: oil }, { workshop_id: ws.id, name: "Higienização", duration_minutes: 30 },
  ]).select("id, name")) as { id: string; name: string }[];
  const start = new Date(Date.now() + 2 * 86_400_000); start.setUTCMinutes(0, 0, 0);
  const appt = await must((await clientFor(customer)).from("appointments").insert({ vehicle_id: vehicle, org_id: customer.orgId, workshop_id: ws.id, requested_by: customer.id,
    requested_start: start.toISOString(), contact_name: "Cliente", catalog_ids: [oil, tires, brakes], service_ids: services.map((s) => s.id) }).select("id").single<{ id: string }>());
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: customer.id }).select("id"));
  const names = new Map((await must(admin().from("maintenance_catalog").select("id, name").in("id", [oil, tires, brakes]))).map((c) => [c.id as string, c.name as string]));

  const w = await login(browser, ws.owner);
  await w.page.goto("/app/oficina/solicitacoes");
  await expect(w.page.getByText(`Óleo e filtro, Higienização, ${names.get(tires)}, ${names.get(brakes)}`)).toBeVisible();
  await w.page.getByRole("button", { name: "Confirmar horário" }).click();
  await expect(w.page.getByText("Óleo e filtro", { exact: false })).toHaveCount(0);
  await w.page.goto(`/app/oficina/os/nova?agendamento=${appt.id}`);
  await expect(w.page.getByRole("listitem").filter({ hasText: "Higienização" })).toBeVisible();
  await w.page.locator("#entry_km").fill("60000");
  await w.page.getByRole("button", { name: "Abrir OS" }).click();
  await expect(w.page).toHaveURL(/\/app\/oficina\/os\/[0-9a-f-]{36}$/);
  const so = w.page.url().split("/").pop()!;

  const box = w.page.locator("details").filter({ hasText: "Adicionar item" });
  await box.locator("summary").click();
  const add = async (label: string, filled: string, link: string) => {
    await box.locator("#requested_key").selectOption({ label });
    await expect(box.locator("#description")).toHaveValue(filled);
    await expect(box.locator("#catalog_id")).toHaveValue(link);
    await box.locator("#unit_price").fill("100,00");
    await box.getByRole("button", { name: "Adicionar ao orçamento" }).click();
    await expect(w.page.getByRole("cell", { name: new RegExp(filled) }).first()).toBeVisible();
    await expect(box.locator("#description")).toHaveValue("");
  };
  await add("Óleo e filtro", "Óleo e filtro", oil);
  await add(names.get(brakes)!, names.get(brakes)!, brakes);
  const api = await clientFor(ws.owner);
  await must(api.from("service_orders").update({ status: "awaiting_approval" }).eq("id", so).select("id"));

  // Dúvida e, depois, aprovação parcial: a tela de solicitações mostra a resposta mais recente.
  const cli = await clientFor(customer);
  const decide = async (decision: string, approved: string[], note: string | null) => {
    const { data: fp } = await cli.rpc("quote_fingerprint", { p_so: so });
    const { error } = await cli.rpc("decide_quote", { p_so: so, p_approved: approved, p_decision: decision, p_fingerprint: fp, p_note: note });
    expect(error).toBeNull();
  };
  await decide("clarification_requested", [], "O óleo é sintético?");
  await w.page.goto("/app/oficina/solicitacoes?aba=orcamentos");
  await expect(w.page.getByText("O óleo é sintético?")).toBeVisible();
  const items = await must(admin().from("service_order_items").select("id, catalog_id, requested_service_id").eq("service_order_id", so));
  const oilItem = items.find((i) => i.catalog_id === oil)!;
  expect(oilItem.requested_service_id).toBe(services.find((s) => s.name === "Óleo e filtro")!.id);
  await decide("approved_partial", [oilItem.id as string], null);
  await w.page.reload();
  await expect(w.page.getByText("O óleo é sintético?")).toHaveCount(0);
  await expect(w.page.locator(`a[href="/app/oficina/os/${so}"]`)).toHaveCount(1);
  await must(api.from("service_orders").update({ status: "in_service" }).eq("id", so).select("id"));
  await must(api.from("service_orders").update({ status: "completed" }).eq("id", so).select("id"));

  // Entrega: pneus e higienização ficaram sem vínculo; as pastilhas foram recusadas e nem aparecem para marcar.
  await w.page.goto(`/app/oficina/os/${so}`);
  const form = w.page.locator("form").filter({ has: w.page.getByRole("button", { name: "Confirmar entrega" }) });
  await expect(form.getByText("Pedido e não aprovado")).toBeVisible();
  await expect(form.locator(`input[name="catalog_ids"][value="${brakes}"]`)).toHaveCount(0);
  await expect(form.locator("li")).toHaveText([/Higienização/, names.get(tires)!]);
  await form.evaluate((f) => { (f as HTMLFormElement).noValidate = true; }); // o servidor também cobra
  await form.getByRole("button", { name: "Confirmar entrega" }).click();
  await expect(form.getByRole("alert")).toContainText("Pedido do cliente sem vínculo com o plano");
  await form.getByText("Marcar outros itens do plano realizados").click();
  await form.locator(`input[name="catalog_ids"][value="${tires}"]`).check();
  await expect(form.locator("li")).toHaveText([/Higienização/]);
  await form.getByLabel("Conferi e quero entregar assim").check();
  await form.getByRole("button", { name: "Confirmar entrega" }).click();
  await expect(w.page.getByText("OS encerrada.")).toBeVisible();

  const record = await must(admin().from("maintenance_records").select("maintenance_record_items(catalog_id)").eq("service_order_id", so).single<{ maintenance_record_items: { catalog_id: string }[] }>());
  expect(record.maintenance_record_items.map((i) => i.catalog_id).sort()).toEqual([oil, tires].sort());
  const plan = await must(admin().from("maintenance_schedules").select("catalog_id, baseline_km, status").eq("vehicle_id", vehicle).in("catalog_id", [oil, tires, brakes]));
  expect(await must(admin().from("audit_logs").select("org_id").eq("action", "service_order.unlinked_confirmed").eq("entity_id", so))).toEqual([{ org_id: customer.orgId }]);
  const of = (id: string) => plan.find((x) => x.catalog_id === id);
  expect(of(oil)).toMatchObject({ baseline_km: 60000, status: "ok" });
  expect(of(tires)).toMatchObject({ baseline_km: 60000 });
  expect(of(brakes)).toMatchObject({ baseline_km: 40000, status: "overdue" });
  await w.context.close();
});

test("ninguém entra na equipe sem aceitar o convite", async ({ browser }) => {
  const [{ owner, id, name }, guest, other] = await Promise.all([createWorkshop("convite"), createUser("conv-mec"), createUser("conv-outro")]);
  const o = await login(browser, owner);
  await o.page.goto("/app/oficina/equipe");
  await o.page.locator("#email").fill(guest.email.toUpperCase());
  await o.page.getByRole("button", { name: "Enviar convite" }).click();
  const notice = o.page.getByText(/\/convite\/oficina\//);
  await expect(notice).toBeVisible();
  const path = /\/convite\/oficina\/[\w-]+/.exec((await notice.textContent())!)![0];
  const members = async () => (await must(admin().from("workshop_employees").select("user_id, role").eq("workshop_id", id).neq("role", "owner")));
  expect(await members()).toEqual([]);

  const x = await login(browser, other);
  await x.page.goto(path);
  await expect(x.page.getByText(/Este convite é para/)).toBeVisible();
  await expect(x.page.getByRole("button", { name: "Aceitar convite" })).toHaveCount(0);

  const g = await login(browser, guest);
  await g.page.goto(path);
  await expect(g.page.getByRole("heading", { name: `Convite para a equipe da ${name}` })).toBeVisible();
  await g.page.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(g.page).toHaveURL(/\/app\/oficina$/);
  expect(await members()).toEqual([{ user_id: guest.id, role: "mechanic" }]);
  await g.page.goto(path);
  await expect(g.page.getByText("Este convite já foi aceito.")).toBeVisible();

  // Convite cancelado deixa de abrir.
  await o.page.locator("#email").fill(other.email);
  await o.page.getByRole("button", { name: "Enviar convite" }).click();
  const second = o.page.getByText(new RegExp(`/convite/oficina/(?!${path.split("/").pop()})`));
  await expect(second).toBeVisible();
  const path2 = /\/convite\/oficina\/[\w-]+/.exec((await second.textContent())!)![0];
  await o.page.getByRole("button", { name: `Cancelar convite de ${other.email}` }).click();
  await o.page.getByRole("button", { name: "Cancelar este convite" }).click();
  await expect(o.page.getByRole("heading", { name: "Convites pendentes" })).toHaveCount(0);
  await x.page.goto(path2);
  await expect(x.page.getByRole("heading", { name: "Convite não encontrado" })).toBeVisible();
  for (const c of [o, x, g]) await c.context.close();
});

test("orçamento alterado depois de aberto não é aprovado às cegas", async ({ browser }) => {
  const [ws, customer] = await Promise.all([createWorkshop("preco"), createUser("preco-cli")]);
  const vehicle = await createVehicle(customer);
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: customer.id }).select("id"));
  const api = await clientFor(ws.owner);
  const so = (await must(api.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Freios" }))) as string;
  const item = await must(api.from("service_order_items").insert({ service_order_id: so, kind: "part", description: "Pastilha", quantity: 1, unit_price_cents: 20000 }).select("id").single<{ id: string }>());
  await must(api.from("service_orders").update({ status: "awaiting_approval" }).eq("id", so).select("id"));
  const { page, context } = await login(browser, customer);
  await page.goto(`/app/agendamentos/os/${so}`);
  await expect(page.getByText("Total se você aprovar tudo")).toBeVisible();
  await must(api.from("service_order_items").update({ unit_price_cents: 90000 }).eq("id", item.id).select("id"));
  await page.getByRole("button", { name: "Enviar decisão" }).click();
  await expect(page.getByText(/A oficina mudou o orçamento/)).toBeVisible();
  const status = async () => must(admin().from("service_order_items").select("approval_status").eq("id", item.id).single());
  expect(await status()).toEqual({ approval_status: "pending" });
  await expect(page.getByText("Total se você aprovar tudo").locator("..")).toContainText("900,00");
  await page.getByRole("button", { name: "Enviar decisão" }).click();
  await expect(page.getByRole("row", { name: /Pastilha/ })).toContainText("Aprovado");
  expect(await status()).toEqual({ approval_status: "approved" });
  expect(await must(admin().from("quote_approvals").select("decision, total_cents").eq("service_order_id", so).single())).toEqual({ decision: "approved_all", total_cents: 90000 });
  await context.close();
});

test("preços trocados entre itens, com o mesmo total, também pedem nova conferência", async ({ browser }) => {
  const [ws, customer, viewer] = await Promise.all([createWorkshop("troca"), createUser("troca-cli", { plan: "family" }), createUser("troca-ve")]);
  await addMember(customer.orgId, viewer, "viewer");
  const vehicle = await createVehicle(customer);
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: customer.id }).select("id"));
  const api = await clientFor(ws.owner);
  const so = (await must(api.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Revisão" }))) as string;
  const add = async (description: string, cents: number) => (await must(api.from("service_order_items").insert({ service_order_id: so, kind: "labor", description, quantity: 1, unit_price_cents: cents }).select("id").single<{ id: string }>())).id;
  const oil = await add("Troca de óleo", 10000), clutch = await add("Embreagem", 50000);
  const ck = await must(api.from("checklists").insert({ service_order_id: so, kind: "check_in", km: 40000 }).select("id").single<{ id: string }>());
  const door = await must(api.from("checklist_items").insert({ checklist_id: ck.id, section: "Lataria", label: "Porta", status: "ok" }).select("id").single<{ id: string }>());
  await must(api.from("service_orders").update({ status: "awaiting_approval" }).eq("id", so).select("id"));

  const { page, context } = await login(browser, customer);
  await page.goto(`/app/agendamentos/os/${so}`);
  await page.getByRole("checkbox", { name: "Aprovar Embreagem" }).uncheck();

  // Com a página do cliente aberta, a oficina troca os preços. O total segue R$ 600,00.
  await must(api.from("service_order_items").update({ unit_price_cents: 50000 }).eq("id", oil).select("id"));
  await must(api.from("service_order_items").update({ unit_price_cents: 10000 }).eq("id", clutch).select("id"));
  await page.getByRole("button", { name: "Enviar decisão" }).click();
  await expect(page.getByText(/A oficina mudou o orçamento/)).toBeVisible();
  const items = async () => (await must(admin().from("service_order_items").select("id, approval_status").eq("service_order_id", so))).map((i) => i.approval_status);
  expect(await items()).toEqual(["pending", "pending"]);
  expect(await must(admin().from("quote_approvals").select("id").eq("service_order_id", so))).toEqual([]);
  await expect(page.getByRole("row", { name: /Troca de óleo/ })).toContainText("500,00");

  // O checklist mudou depois que a página abriu: a assinatura não vale para o que não foi visto.
  await must(api.from("checklist_items").update({ status: "damaged", note: "Amassado" }).eq("id", door.id).select("id"));
  const canvas = page.getByRole("img", { name: /Área para assinar/ });
  const sign = async () => {
    await canvas.hover({ position: { x: 30, y: 60 } }); // espera a tela parar de se mexer
    const box = (await canvas.boundingBox())!;
    await page.mouse.down();
    for (let i = 1; i <= 14; i++) await page.mouse.move(box.x + 30 + i * 12, box.y + 60 + (i % 2 ? 25 : -20));
    await page.mouse.up();
    await page.getByRole("button", { name: "Assinar e confirmar" }).click();
  };
  await sign();
  await expect(page.getByText(/A oficina mudou o checklist/)).toBeVisible();
  expect(await must(admin().from("checklists").select("customer_confirmed_by").eq("id", ck.id).single())).toEqual({ customer_confirmed_by: null });
  await expect(page.getByText("Amassado")).toBeVisible();

  // Quem só visualiza não assina.
  const v = await login(browser, viewer);
  await v.page.goto(`/app/agendamentos/os/${so}`);
  await expect(v.page.getByText("Amassado")).toBeVisible();
  await expect(v.page.getByRole("button", { name: "Assinar e confirmar" })).toHaveCount(0);
  await v.context.close(); await context.close();
});

test("outra oficina e outro cliente não abrem a OS", async ({ browser }) => {
  const [ws, rival, customer, stranger] = await Promise.all([createWorkshop("os-a"), createWorkshop("os-b"), createUser("os-c"), createUser("os-d")]);
  const vehicle = await createVehicle(customer);
  await must(admin().from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "basic", granted_by: customer.id }).select("id"));
  const so = (await must((await clientFor(ws.owner)).rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Revisão" }))) as string;
  const r = await login(browser, rival.owner);
  expect((await r.page.goto(`/app/oficina/os/${so}`))?.status()).toBe(404);
  const s = await login(browser, stranger);
  expect((await s.page.goto(`/app/agendamentos/os/${so}`))?.status()).toBe(404);
  // Sem autorização do dono, a oficina não abre OS.
  const other = await createVehicle(stranger);
  const { error } = await (await clientFor(ws.owner)).rpc("open_service_order", { p_ws: ws.id, p_vehicle: other, p_appointment: null, p_entry_km: 1, p_requested: null });
  expect(error?.message).toContain("NO_VEHICLE_GRANT");
  await r.context.close(); await s.context.close();
});

test("conversa chega ao vivo nos dois lados e marca como lida", async ({ browser }) => {
  const [{ owner, id, name }, customer] = await Promise.all([createWorkshop("chat"), createUser("chat-cliente", { name: "Joana Chat" })]);
  const vehicle = await createVehicle(customer);
  const start = new Date(Date.now() + 2 * 86_400_000); start.setUTCMinutes(0, 0, 0);
  await must((await clientFor(customer)).from("appointments").insert({ vehicle_id: vehicle, org_id: customer.orgId, workshop_id: id, requested_by: customer.id, requested_start: start.toISOString(), contact_name: "Joana Chat" }).select("id"));
  const c = await login(browser, customer);
  const w = await login(browser, owner);
  await c.page.goto("/app/agendamentos");
  await c.page.getByRole("button", { name: "Conversar" }).click();
  await expect(c.page).toHaveURL(/\/app\/chat\/[0-9a-f-]{36}/);
  await expect(c.page.locator('[data-connection="live"]')).toBeVisible({ timeout: 15_000 });
  await expect(c.page.getByRole("heading", { name })).toBeVisible();
  await w.page.goto(`/app/oficina/conversas/${c.page.url().split("/").pop()}`);
  await expect(w.page.locator('[data-connection="live"]')).toBeVisible({ timeout: 15_000 });

  await c.page.getByLabel("Mensagem", { exact: true }).fill("Posso levar o carro às 9h?");
  await c.page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(w.page.getByRole("log").getByText("Posso levar o carro às 9h?")).toBeVisible({ timeout: 5_000 });
  await w.page.getByLabel("Mensagem", { exact: true }).fill("Pode sim, até lá!");
  await w.page.getByLabel("Mensagem", { exact: true }).press("Enter");
  await expect(c.page.getByRole("log").getByText("Pode sim, até lá!")).toBeVisible({ timeout: 5_000 });
  await expect(w.page.getByText(/Lida às/)).toBeVisible();
  await expect(c.page.getByRole("log").getByText("Pode sim, até lá!")).toHaveCount(1); // sem duplicar

  const intruder = await login(browser, await createUser("chat-intruso"));
  expect((await intruder.page.goto(new URL(c.page.url()).pathname))?.status()).toBe(404);
  for (const x of [c, w, intruder]) await x.context.close();
});

test("oficina troca e cancela o horário proposto, com aviso fora do expediente, e o cliente acompanha", async ({ browser }) => {
  const [{ owner, id }, customer] = await Promise.all([createWorkshop("proposta"), createUser("proposta-cliente", { name: "Rui Cliente" })]);
  const vehicle = await createVehicle(customer);
  const service = await must(admin().from("workshop_services").select("id").eq("workshop_id", id).single<{ id: string }>());
  const appt = (await must((await clientFor(customer)).from("appointments").insert({
    org_id: customer.orgId, vehicle_id: vehicle, workshop_id: id, requested_by: customer.id, requested_start: `${day(3)}T10:00:00-03:00`, service_ids: [service.id],
  }).select("id").single<{ id: string }>())).id;
  const hours = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, [["08:00", "18:00"]]]));
  await must(admin().from("workshops").update({ opening_hours: hours }).eq("id", id).select("id"));
  const state = async () => must(admin().from("appointments").select("status, confirmed_start, response_note").eq("id", appt).single<{ status: string; confirmed_start: string | null; response_note: string | null }>());
  const at = async () => Date.parse((await state()).confirmed_start ?? "");
  const w = await login(browser, owner, { viewport: { width: 390, height: 844 } });
  const c = await login(browser, customer, { viewport: { width: 390, height: 844 } });

  // Primeira proposta: o aviso aparece antes do envio e não impede.
  await w.page.goto("/app/oficina/agenda");
  await w.page.locator("summary", { hasText: "Propor outro horário" }).click();
  const start = w.page.getByLabel("Novo horário");
  await start.fill(`${day(4)}T21:00`);
  await expect(w.page.getByText(/Atenção: o horário está fora do expediente/)).toBeVisible();
  expect((await state()).status).toBe("requested");
  await w.page.getByRole("button", { name: "Propor outro horário" }).click();
  await expect(w.page.getByText("Aguardando o cliente aceitar o novo horário.")).toBeVisible();
  expect(await at()).toBe(Date.parse(`${day(4)}T21:00:00-03:00`));
  await c.page.goto("/app/agendamentos");
  const stale = c.page.getByRole("button", { name: /^Aceitar .*21:00/ });
  await expect(stale).toBeVisible();

  // Corrige a proposta enquanto o cliente está com a página antiga aberta.
  await w.page.locator("summary", { hasText: "Propor outro horário" }).click();
  await expect(start).toHaveValue(`${day(4)}T21:00`);
  await start.fill(`${day(4)}T09:00`);
  await expect(w.page.getByText(/fora do expediente/)).toHaveCount(0);
  await expectNoOverflow(w.page);
  await w.page.getByRole("button", { name: "Enviar novo horário" }).click();
  await expect(w.page.getByText(/O horário anterior foi liberado e o cliente foi avisado/)).toBeVisible();
  await stale.click();
  await expect(c.page.getByText(/A oficina mudou o horário proposto depois que você abriu a página/)).toBeVisible();
  await expect(c.page.getByRole("button", { name: /^Aceitar .*09:00/ })).toBeVisible();
  await expectNoOverflow(c.page);
  expect((await state()).status).toBe("reschedule_proposed");

  // Cancela com motivo; motivo curto é recusado.
  await w.page.locator("summary", { hasText: "Cancelar agendamento" }).click();
  const reason = w.page.getByLabel(/Motivo/);
  await reason.evaluate((el) => el.removeAttribute("minlength"));
  await reason.fill("abc");
  await w.page.getByRole("button", { name: "Cancelar agendamento" }).click();
  await expect(w.page.getByText(/Escreva o motivo do cancelamento/)).toBeVisible();
  await reason.fill("Elevador quebrado");
  await w.page.getByRole("button", { name: "Cancelar agendamento" }).click();
  await expect(w.page.getByText("Nenhum agendamento pendente")).toBeVisible();
  expect(await state()).toMatchObject({ status: "canceled", response_note: "Elevador quebrado" });
  await c.page.goto("/app/agendamentos");
  await expect(c.page.getByText("Oficina: Elevador quebrado")).toBeVisible();
  await expect(c.page.getByRole("button", { name: /^Aceitar/ })).toHaveCount(0);
  for (const x of [w, c]) await x.context.close();
});
