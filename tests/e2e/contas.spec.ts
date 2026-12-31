import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { addMember, admin, clientFor, createUser, createVehicle, day, login, must } from "./support/db";
import { expectNoOverflow } from "./support/page";
import { createWorkshop } from "./support/workshop";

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
  const form = page.locator("form").filter({ has: page.locator(`input[value="${req.id}"]`) }).filter({ has: page.locator("select") });
  await form.locator("select[name=status]").selectOption("completed");
  await form.locator("textarea").fill("Seus dados pessoais foram excluídos.");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByText(/Marque a confirmação/)).toBeVisible();
  await form.locator("select[name=status]").selectOption("completed");
  await form.locator("textarea").fill("Seus dados pessoais foram excluídos.");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Salvar" }).click();
  // Sem o contato marcado, o banco recusa; o e-mail está à vista e o aviso continua depois de recarregar.
  await expect(form.getByText(/marque o contato como feito antes/)).toBeVisible();
  expect(await must(admin().from("profiles").select("full_name").eq("id", person.id).single())).toEqual({ full_name: "Titular Saindo" });
  await page.reload();
  const card = page.locator("div").filter({ has: form }).filter({ hasText: "Falta falar com o titular" }).last();
  await expect(card.getByRole("link", { name: person.email })).toHaveAttribute("href", `mailto:${person.email}`);
  await card.getByRole("button", { name: "Marcar contato como feito" }).click();
  await expect(page.getByText(new RegExp(`Contato com ${person.email} feito em`))).toBeVisible();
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

test("titular lê a resposta inteira do pedido de dados em Configurações", async ({ browser }) => {
  const [person, boss, other] = await Promise.all([createUser("lgpd-le"), createUser("lgpd-responde", { staff: "support" }), createUser("lgpd-outro")]);
  const req = await must((await clientFor(person)).from("data_subject_requests").insert({ user_id: person.id, kind: "access" }).select("id").single<{ id: string }>());
  const answer = `Início da resposta.\n${"Dados guardados na sua conta. ".repeat(130)}\nFim da resposta.`;
  const a = await login(browser, boss);
  await a.page.goto("/admin/moderacao?aba=lgpd");
  const form = a.page.locator("form").filter({ has: a.page.locator(`input[value="${req.id}"]`) });
  await form.locator("select[name=status]").selectOption("completed");
  await form.locator("textarea").fill(answer);
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form).toHaveCount(0);
  const { page, context } = await login(browser, person, { viewport: { width: 390, height: 844 } });
  await page.goto("/app/notificacoes");
  await expect(page.getByText(/Leia a resposta completa em Configurações/)).toBeVisible();
  await page.goto("/app/configuracoes#solicitacoes");
  await expect(page.locator("#solicitacoes")).toContainText("Início da resposta.");
  await expect(page.locator("#solicitacoes")).toContainText("Fim da resposta.");
  await expectNoOverflow(page);
  expect((await (await clientFor(other)).from("data_subject_requests").select("id").eq("id", req.id)).data).toEqual([]);
  await a.context.close(); await context.close();
});

test("exclusão funciona para conta com dados completos, e a sessão antiga não escreve mais", async ({ browser }) => {
  test.setTimeout(120_000);
  const [person, boss, ws] = await Promise.all([createUser("cheia", { name: "Zuleica Completa" }), createUser("cheia-adm", { staff: "admin" }), createWorkshop("cheia")]);
  const SECRET = "Zuleica 11987654321";
  const api = await clientFor(person), shop = await clientFor(ws.owner);
  const vehicle = await createVehicle(person);
  await must(api.from("vehicles").update({ notes: SECRET }).eq("id", vehicle).select("id"));

  // Dois documentos em prazos já concluídos: um a pessoa exclui pela tela, o outro fica para a exclusão da conta.
  for (const [kind, title] of [["insurance", "Apólice antiga"], ["other", SECRET]]) {
    const path = `${person.orgId}/${vehicle}/${crypto.randomUUID()}.pdf`;
    const doc = await must(api.from("vehicle_documents").insert({ vehicle_id: vehicle, org_id: person.orgId, doc_type: "insurance", title, storage_path: path, mime_type: "application/pdf", size_bytes: 20, uploaded_by: person.id }).select("id").single<{ id: string }>());
    expect((await api.storage.from("vehicle-files").upload(path, Buffer.from("%PDF-1.4 e2e de teste"), { contentType: "application/pdf" })).error).toBeNull();
    const dl = await must(api.from("vehicle_deadlines").insert({ vehicle_id: vehicle, org_id: person.orgId, kind, title, due_on: day(5), document_id: doc.id }).select("id").single<{ id: string }>());
    expect((await api.rpc("complete_deadline", { p_deadline: dl.id, p_next_due: day(370) })).error).toBeNull();
  }
  const p = await login(browser, person);
  await p.page.goto(`/app/veiculos/${vehicle}?aba=documentos`);
  const row = p.page.getByRole("listitem").filter({ hasText: "Apólice antiga" }).filter({ has: p.page.getByRole("button", { name: "Excluir", exact: true }) });
  await row.getByRole("button", { name: "Excluir", exact: true }).click();
  await p.page.getByRole("button", { name: "Excluir definitivamente" }).click();
  await expect.poll(async () => (await must(admin().from("vehicle_documents").select("title").eq("vehicle_id", vehicle))).map((d) => d.title)).toEqual([SECRET]);

  await must(api.from("vehicle_share_links").insert({ vehicle_id: vehicle, org_id: person.orgId, token_hash: createHash("sha256").update(vehicle).digest("hex"), label: SECRET, expires_at: new Date(Date.now() + 86_400_000).toISOString() }).select("id"));
  await must(api.from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "history", granted_by: person.id }).select("id"));
  const so = (await must(shop.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: SECRET }))) as string;
  const chat = (await must(api.rpc("open_conversation", { p_so: so }))) as string;
  await must(api.from("chat_messages").insert({ conversation_id: chat, sender_id: person.id, kind: "text", body: SECRET }).select("id"));
  const item = await must(shop.from("service_order_items").insert({ service_order_id: so, kind: "labor", description: "Revisão", unit_price_cents: 10000 }).select("id").single<{ id: string }>());
  await must(shop.from("service_orders").update({ status: "awaiting_approval" }).eq("id", so).select("id"));
  const prints = (await must(api.rpc("service_order_view", { p_so: so }))) as { quote: string };
  expect((await api.rpc("decide_quote", { p_so: so, p_approved: [item.id], p_decision: "approved_all", p_fingerprint: prints.quote, p_note: SECRET })).error).toBeNull();
  for (const status of ["in_service", "completed"]) await must(shop.from("service_orders").update({ status }).eq("id", so).select("id"));
  expect((await shop.rpc("deliver_service_order", { p_so: so, p_exit_km: 40010 })).error).toBeNull();
  await must(api.from("reviews").insert({ workshop_id: ws.id, author_id: person.id, service_order_id: so, rating: 4, comment: SECRET }).select("id"));
  const req = await must(api.from("data_subject_requests").insert({ user_id: person.id, kind: "deletion", details: SECRET }).select("id").single<{ id: string }>());

  const { page, context } = await login(browser, boss);
  await page.goto("/admin/moderacao?aba=lgpd");
  const form = page.locator("form").filter({ has: page.locator(`input[value="${req.id}"]`) }).filter({ has: page.locator("select") });
  await page.locator("form").filter({ has: page.locator(`input[value="${req.id}"]`) }).getByRole("button", { name: "Marcar contato como feito" }).click();
  await expect(page.getByText(new RegExp(`Contato com ${person.email} feito em`))).toBeVisible();
  await form.locator("select[name=status]").selectOption("completed");
  await form.locator("textarea").fill("Seus dados pessoais foram excluídos.");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator(`input[value="${req.id}"]`)).toHaveCount(0);

  const left = await Promise.all([
    must(admin().from("vehicles").select("plate, notes").eq("id", vehicle)), must(admin().from("vehicle_deadlines").select("title, notes, document_id").eq("vehicle_id", vehicle)),
    must(admin().from("vehicle_documents").select("title").eq("vehicle_id", vehicle)), must(admin().from("vehicle_share_links").select("label").eq("vehicle_id", vehicle)),
    must(admin().from("chat_messages").select("body").eq("conversation_id", chat)), must(admin().from("reviews").select("comment").eq("service_order_id", so)),
    must(admin().from("service_orders").select("requested_services").eq("id", so)), must(admin().from("quote_approvals").select("note").eq("service_order_id", so)),
    must(admin().from("data_subject_requests").select("details").eq("id", req.id)), must(admin().from("notifications").select("title, body").eq("user_id", ws.owner.id)),
  ]);
  expect(JSON.stringify(left)).not.toContain("Zuleica");
  // O que fica: a nota e o serviço feito, sem identificação.
  expect(await must(admin().from("reviews").select("rating").eq("service_order_id", so).single())).toEqual({ rating: 4 });
  expect(await must(admin().from("maintenance_records").select("total_cost_cents").eq("service_order_id", so).single())).toEqual({ total_cost_cents: 10000 });

  // O token emitido antes ainda não venceu, mas não lê nem escreve.
  expect((await api.from("vehicles").select("id")).data ?? []).toEqual([]);
  expect((await api.rpc("create_organization", { p_name: "Voltei", p_kind: "family" })).error?.message).toContain("FORBIDDEN");
  await api.from("profiles").update({ full_name: "Voltei" }).eq("id", person.id);
  expect(await must(admin().from("profiles").select("full_name").eq("id", person.id).single())).toEqual({ full_name: "Conta excluída" });
  await p.page.goto("/app/garagem");
  await expect(p.page).toHaveURL(/\/entrar/);
  await p.context.close(); await context.close();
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
