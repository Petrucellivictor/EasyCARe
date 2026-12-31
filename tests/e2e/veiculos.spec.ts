import { expect, test, type Page } from "@playwright/test";
import { addMember, admin, br, catalogId, clientFor, createUser, createVehicle, day, login, must, uniquePlate, type TestUser } from "./support/db";
import { required } from "./support/env";
import { expectNoOverflow, PDF } from "./support/page";

interface NewVehicle { type: string; make: string; model: string; plate: string; km: string }
/** Preenche e envia o cadastro na página já aberta. */
async function submitVehicle(page: Page, v: NewVehicle) {
  await page.getByText(v.type, { exact: true }).click();
  await expect(page.getByRole("radio", { name: v.type, exact: true })).toBeChecked();
  await page.locator("#make_name").fill(v.make);
  await page.locator("#model_name").fill(v.model);
  await page.locator("#plate").fill(v.plate);
  await page.locator("#current_km").fill(v.km);
  await page.locator("#weekly_km_avg").fill("700");
  await page.locator('form button[type="submit"]', { hasText: /cadastrar/i }).click();
}
async function registerVehicle(page: Page, v: NewVehicle): Promise<string> {
  await page.goto("/app/veiculos/novo");
  await submitVehicle(page, v);
  await expect(page.getByText("Veículo cadastrado!")).toBeVisible();
  return new URL(page.url()).pathname.split("/").pop()!;
}

async function setInterval(page: Page, vehicle: string, item: string, km: string, months: string) {
  await page.goto(`/app/veiculos/${vehicle}?aba=manutencoes`);
  const row = page.getByRole("listitem").filter({ has: page.getByRole("switch", { name: `Acompanhar ${item}`, exact: true }) });
  await row.getByText(/Configurar intervalo|Editar meu intervalo|Usar outro intervalo/).click();
  await row.locator('[name="km_interval"]').fill(km);
  await row.locator('[name="months_interval"]').fill(months);
  await row.getByRole("button", { name: "Salvar intervalo" }).click();
  await expect(row.getByText("Intervalo salvo e previsão recalculada.")).toBeVisible();
}

async function recordService(page: Page, vehicle: string, item: string, date: string, km: string) {
  await page.goto(`/app/veiculos/${vehicle}/registrar`);
  await page.getByText(item, { exact: true }).click();
  await expect(page.locator("#title")).toHaveValue(item);
  await page.locator("#performed_at").fill(date);
  await page.locator("#km").fill(km);
  await page.locator("#provider_name").fill("Oficina do Zé");
  await page.locator("#labor_cost").fill("120,00");
  await page.locator("#parts_cost").fill("230,50");
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page.getByText("Manutenção registrada. O ciclo foi reiniciado")).toBeVisible();
}

const schedule = async (vehicle: string, code: string) => must(admin().from("maintenance_schedules")
  .select("id, status, due_by, due_km, estimated_due_date, remaining_km").eq("vehicle_id", vehicle).eq("catalog_id", await catalogId(code))
  .single<{ id: string; status: string; due_by: string; due_km: number | null; estimated_due_date: string; remaining_km: number | null }>());

test("cadastra carro e moto, e o terceiro veículo é recusado no plano gratuito", async ({ browser }) => {
  const u = await createUser("garagem");
  const { page, context } = await login(browser, u);
  const late = await context.newPage(); // formulário aberto antes de o plano encher
  await late.goto("/app/veiculos/novo");
  for (const v of [
    { type: "Carro", make: "Fiat", model: "Argo", plate: uniquePlate(), km: "45000" },
    { type: "Moto", make: "Honda", model: "CG 160", plate: uniquePlate(), km: "12.500" },
  ]) {
    await registerVehicle(page, v);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${v.make} ${v.model}`);
  }
  await page.goto("/app/veiculos/novo");
  await expect(page.getByText(/Seu plano Gratuito permite até 2 veículo/)).toBeVisible();
  await submitVehicle(late, { type: "Caminhão", make: "Volvo", model: "FH 540", plate: uniquePlate(), km: "300000" });
  await expect(late.getByText("Seu plano atingiu o limite de veículos ativos.")).toBeVisible();
  await expect(late.locator("#make_name")).toHaveValue("Volvo"); // não perde o que foi digitado

  // Pela API, sem passar pela tela, o banco também recusa.
  const api = await clientFor(u);
  const { error } = await api.from("vehicles").insert({ org_id: u.orgId, created_by: u.id, vehicle_type: "truck", make_name: "Volvo", model_name: "FH", current_km: 1 });
  expect(error?.message).toContain("PLAN_VEHICLE_LIMIT");
  const rows = await must(admin().from("vehicles").select("vehicle_type, current_km").eq("org_id", u.orgId).order("current_km"));
  expect(rows).toEqual([{ vehicle_type: "motorcycle", current_km: 12500 }, { vehicle_type: "car", current_km: 45000 }]);
  await context.close();
});

test("cadastra caminhão com itens próprios do tipo e valida placa e quilometragem", async ({ browser }) => {
  const u = await createUser("caminhao");
  const { page, context } = await login(browser, u);
  await page.goto("/app/veiculos/novo");
  await submitVehicle(page, { type: "Caminhão", make: "Scania", model: "R450", plate: "12", km: "300000" });
  await expect(page.getByText("Placa inválida")).toBeVisible();
  const id = await registerVehicle(page, { type: "Caminhão", make: "Scania", model: "R450", plate: uniquePlate(), km: "300000" });
  await page.goto(`/app/veiculos/${id}?aba=manutencoes`);
  await expect(page.getByText("Troca de óleo do motor")).toBeVisible();
  await expect(page.getByText("Kit relação (corrente, coroa e pinhão)")).toHaveCount(0);

  await page.goto(`/app/veiculos/${id}`);
  await page.locator("input#km").fill("299000");
  await page.getByRole("button", { name: "Atualizar quilometragem" }).click();
  await expect(page.getByText("menor que a última registrada")).toBeVisible();
  await page.locator("input#km").fill("301.500");
  await page.getByRole("button", { name: "Atualizar quilometragem" }).click();
  await expect(page.getByText("Quilometragem atualizada e previsões recalculadas.")).toBeVisible();
  expect(await must(admin().from("vehicles").select("current_km").eq("id", id).single())).toEqual({ current_km: 301500 });
  await context.close();
});

test("previsão vence por km ou por tempo, o que vier primeiro, e o registro inicia novo ciclo", async ({ browser }) => {
  const u = await createUser("previsao");
  const { page, context } = await login(browser, u);
  const id = await registerVehicle(page, { type: "Carro", make: "Fiat", model: "Argo", plate: uniquePlate(), km: "45000" }); // 700 km por semana = 100 por dia

  await setInterval(page, id, "Troca de óleo do motor", "5000", "12"); // faltam 4.000 km = 40 dias
  await setInterval(page, id, "Filtro de ar do motor", "50000", "2"); // 2 meses chegam antes de 50.000 km
  await recordService(page, id, "Troca de óleo do motor", day(-5), "44000");
  await recordService(page, id, "Filtro de ar do motor", day(-5), "44000");

  const oil = await schedule(id, "engine_oil");
  expect(oil).toMatchObject({ due_by: "km", due_km: 49000, remaining_km: 4000, estimated_due_date: day(40), status: "scheduled" });
  const air = await schedule(id, "air_filter");
  expect(air.due_by).toBe("time");
  expect(Date.parse(air.estimated_due_date)).toBeLessThan(Date.parse(day(62)));

  await page.goto(`/app/veiculos/${id}`);
  const line = (name: string) => page.getByRole("listitem").filter({ hasText: name }).filter({ hasText: "vence por" });
  await expect(line("Troca de óleo do motor")).toContainText(br(day(40)));
  await expect(line("Troca de óleo do motor")).toContainText("vence por km");
  await expect(line("Filtro de ar do motor")).toContainText("vence por tempo");

  // Rodou além do limite: vencida. Registrar de novo reinicia o ciclo.
  await page.locator("input#km").fill("49500");
  await page.getByRole("button", { name: "Atualizar quilometragem" }).click();
  await expect(page.getByText("Quilometragem atualizada")).toBeVisible();
  await expect(line("Troca de óleo do motor")).toContainText("além do limite");
  expect((await schedule(id, "engine_oil")).status).toBe("overdue");
  await recordService(page, id, "Troca de óleo do motor", day(0), "49500");
  expect(await schedule(id, "engine_oil")).toMatchObject({ due_km: 54500, due_by: "km", status: "scheduled" });
  await context.close();
});

test("tarefa diária exige o segredo e avisa uma vez só", async ({ browser, request }) => {
  const u = await createUser("cron");
  const { page, context } = await login(browser, u);
  const id = await registerVehicle(page, { type: "Carro", make: "Fiat", model: "Argo", plate: uniquePlate(), km: "45000" });
  await setInterval(page, id, "Troca de óleo do motor", "5000", "12");
  await recordService(page, id, "Troca de óleo do motor", day(-60), "39000");
  await must(admin().from("vehicle_deadlines").insert({ vehicle_id: id, org_id: u.orgId, kind: "licensing", title: "Licenciamento e2e", due_on: day(7), created_by: u.id }).select("id"));

  expect((await request.get("/api/cron/maintenance")).status()).toBe(401);
  expect((await request.get("/api/cron/maintenance", { headers: { authorization: "Bearer errado" } })).status()).toBe(401);
  const run = () => request.get("/api/cron/maintenance", { headers: { authorization: `Bearer ${required("CRON_SECRET")}` }, timeout: 60_000 });
  const mine = () => must(admin().from("notifications").select("kind, title").eq("user_id", u.id).order("kind"));
  // As tarefas do gateway olham o banco inteiro, e outra suíte derruba o Asaas falso de propósito; ela confere essas tarefas.
  const failures = async (r: Awaited<ReturnType<typeof run>>) => Object.entries((await r.json()) as Record<string, { error?: string }>)
    .filter(([job, v]) => v.error && !["refund_checks", "gateway_intents", "gateway_cancellations"].includes(job));
  expect(await failures(await run())).toEqual([]);
  const after1 = await mine();
  expect(after1.map((n) => n.kind).sort()).toEqual(["document_expiring", "maintenance_overdue"]);
  expect(await failures(await run())).toEqual([]);
  expect(await mine()).toEqual(after1);

  await page.goto("/app/notificacoes");
  await expect(page.getByText("Manutenção preventiva vencida: Troca de óleo do motor")).toHaveCount(1);
  await expect(page.getByText(/Licenciamento e2e/).first()).toBeVisible();
  await context.close();
});

test("documento é privado: outra conta não abre nem com o caminho exato", async ({ browser }) => {
  const [u, other] = await Promise.all([createUser("doc"), createUser("doc-intruso")]);
  const id = await createVehicle(u);
  const a = await login(browser, u);
  await a.page.goto(`/app/veiculos/${id}?aba=documentos`);
  await a.page.locator("#file").setInputFiles(PDF);
  await a.page.locator("#title").fill("CRLV 2026");
  await a.page.getByRole("button", { name: "Enviar documento" }).click();
  await expect(a.page.getByText("Documento enviado.")).toBeVisible();
  const href = await a.page.getByRole("link", { name: /CRLV 2026/ }).getAttribute("href");
  const own = await a.context.request.get(href!);
  expect(own.status()).toBe(200);
  expect((await own.body()).toString("latin1")).toContain("%PDF-1.4");

  const b = await login(browser, other);
  expect((await b.context.request.get(href!)).status()).toBe(404);
  expect((await b.page.goto(`/app/veiculos/${id}`))?.status()).toBe(404);
  const api = await clientFor(other);
  expect((await api.from("vehicle_documents").select("id").eq("vehicle_id", id)).data).toEqual([]);
  const path = new URL(href!, "http://x").searchParams.get("path")!;
  expect((await api.storage.from("vehicle-files").download(path)).error).toBeTruthy();
  const anon = await browser.newContext();
  const res = await anon.request.get(href!, { maxRedirects: 0 });
  expect(res.headers().location).toContain("/entrar");
  await a.context.close(); await b.context.close(); await anon.close();
});

test("arquivo de tipo proibido é recusado", async ({ browser }) => {
  const u = await createUser("tipo");
  const id = await createVehicle(u);
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}?aba=documentos`);
  await page.locator("#file").setInputFiles({ name: "virus.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") });
  await page.getByRole("button", { name: "Enviar documento" }).click();
  await expect(page.getByText("Formato não permitido")).toBeVisible();
  await context.close();
});

async function withHistory(u: TestUser) {
  const id = await createVehicle(u, { make_name: "Toyota", model_name: "Corolla", plate: "QWE4R56" });
  const api = await clientFor(u);
  for (const [title, km, date] of [["Troca de óleo antiga", 20000, day(-400)], ["=SOMA(1;2)", 30000, day(-30)]] as const) {
    await must(api.rpc("record_maintenance", { p_vehicle: id, p_title: title, p_performed_at: date, p_km: km, p_performer: "workshop", p_catalog_ids: [await catalogId("engine_oil")], p_provider_name: "Oficina X", p_labor_cents: 10000, p_parts_cents: 5050 }));
  }
  return id;
}

test("histórico filtra, exporta CSV seguro e imprime", async ({ browser }) => {
  const u = await createUser("historico");
  const id = await withHistory(u);
  const { page, context } = await login(browser, u);
  await page.goto("/app/historico");
  await expect(page.getByText("Troca de óleo antiga")).toBeVisible();
  await page.getByLabel("De", { exact: true }).fill(day(-60));
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page.getByText("Troca de óleo antiga")).toHaveCount(0);
  const csv = await (await context.request.get((await page.getByRole("link", { name: "Exportar CSV" }).getAttribute("href"))!)).text();
  expect(csv).toContain("'=SOMA(1;2)"); // não vira fórmula na planilha
  expect(csv).toContain('"150,50"');
  expect(csv).not.toContain("Troca de óleo antiga");

  await page.goto(`/app/veiculos/${id}/imprimir`);
  await expect(page.getByRole("heading", { name: /Toyota Corolla/ })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(3);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeHidden();
  await context.close();
});

test("registro anulado continua visível, com o motivo", async ({ browser }) => {
  const u = await createUser("anular");
  const id = await withHistory(u);
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}?aba=historico`);
  await page.getByRole("button", { name: "Anular registro" }).last().click();
  await page.locator("#reason").fill("Lançado no veículo errado");
  await page.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(page.getByText(/Anulado em .*Lançado no veículo errado/)).toBeVisible();
  await context.close();
});

test("km de manutenção anulada: avisa no topo, sugere a anterior e só corrige com motivo", async ({ browser }) => {
  const [u, viewer] = await Promise.all([createUser("km-anulada", { plan: "family" }), createUser("km-motorista")]);
  await addMember(u.orgId, viewer, "driver");
  const id = await createVehicle(u, { current_km: 40000 });
  const api = await clientFor(u);
  await must(api.from("vehicle_odometer_readings").insert({ vehicle_id: id, km: 40100, source: "manual", recorded_by: u.id }).select("id"));
  await must(api.rpc("record_maintenance", { p_vehicle: id, p_title: "Troca de óleo", p_performed_at: day(), p_km: 44500, p_performer: "self", p_catalog_ids: [await catalogId("engine_oil")] }));
  const { page, context } = await login(browser, u, { viewport: { width: 390, height: 844 } });
  await page.goto(`/app/veiculos/${id}?aba=historico`);
  const notice = page.getByRole("region", { name: "A quilometragem atual (44.500 km) veio deste registro" });
  await expect(notice).toHaveCount(0);
  await page.getByRole("button", { name: "Anular registro" }).click();
  await page.locator("#reason").fill("Km digitada errada");
  await page.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(notice).toBeFocused();
  await expect(notice).toBeInViewport();
  await expect(notice.getByLabel(/Quilometragem certa/)).toHaveValue("40.100");
  // Só sugere: nada mudou, e o aviso continua depois de recarregar.
  expect(await must(admin().from("vehicles").select("current_km").eq("id", id).single())).toEqual({ current_km: 44500 });
  await page.reload();
  await expect(notice).toBeVisible();
  await expectNoOverflow(page);
  for (const b of await notice.getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // Motorista vê o motivo, sem formulário.
  const d = await login(browser, viewer);
  await d.page.goto(`/app/veiculos/${id}`);
  await expect(d.page.getByText(/chame o gestor da conta/)).toBeVisible();
  await expect(d.page.getByRole("button", { name: "Corrigir quilometragem" })).toHaveCount(0);
  await d.context.close();

  // Motivo curto é recusado pelo servidor e o que foi digitado fica.
  await notice.getByLabel(/Motivo/).evaluate((el) => el.removeAttribute("minlength"));
  await notice.getByLabel(/Motivo/).fill("abc");
  await notice.getByRole("button", { name: "Corrigir quilometragem" }).click();
  await expect(notice.getByText("Escreva o motivo (mínimo 5 letras).")).toBeVisible();
  await expect(notice.getByLabel(/Quilometragem certa/)).toHaveValue("40.100");
  await notice.getByLabel(/Motivo/).fill("Número digitado errado");
  await notice.getByRole("button", { name: "Corrigir quilometragem" }).click();
  await expect(page.getByText("Quilometragem corrigida.")).toBeVisible();
  await expect(notice).toHaveCount(0);
  expect(await must(admin().from("vehicle_odometer_readings").select("km, previous_km, note").eq("vehicle_id", id).eq("is_correction", true).single()))
    .toEqual({ km: 40100, previous_km: 44500, note: "Correção: Número digitado errado" });
  await context.close();
});

test("km de abastecimento anulado: quem gerencia confirma que o número está certo", async ({ browser }) => {
  const u = await createUser("km-tanque");
  const id = await createVehicle(u, { current_km: 40000 });
  await must((await clientFor(u)).from("fuel_logs").insert({ vehicle_id: id, org_id: u.orgId, filled_at: day(), km: 40500, fuel: "gasoline", quantity: 40, total_cents: 24000, full_tank: true, created_by: u.id }).select("id"));
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}?aba=abastecimentos`);
  await page.getByRole("button", { name: "Anular registro" }).click();
  await page.locator("#reason").fill("Valor pago errado");
  await page.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(page.getByRole("heading", { name: "A quilometragem atual (40.500 km) veio deste registro" })).toBeVisible();
  await page.getByRole("button", { name: "A quilometragem atual está certa" }).click();
  await expect(page.getByText("Quilometragem atualizada e previsões recalculadas.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/veio deste registro/)).toHaveCount(0);
  expect(await must(admin().from("vehicles").select("current_km").eq("id", id).single())).toEqual({ current_km: 40500 });
  await context.close();
});

test("quilometragem absurda é recusada, e a correção para baixo guarda o motivo", async ({ browser }) => {
  const u = await createUser("km");
  const id = await createVehicle(u, { current_km: 400000 });
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}`);
  await page.locator("#km input[name=km]").first().fill("900000");
  await page.getByRole("button", { name: "Atualizar quilometragem" }).click();
  await expect(page.getByText(/muito acima da última registrada/)).toBeVisible();
  await page.getByText("Corrigir quilometragem", { exact: true }).click();
  await page.getByLabel(/Quilometragem certa/).fill("40.000");
  await page.locator("#correct_reason").fill("Digitei um zero a mais");
  await page.getByRole("button", { name: "Salvar correção" }).click();
  await expect(page.getByText("Quilometragem corrigida.")).toBeVisible();
  expect(await must(admin().from("vehicles").select("current_km").eq("id", id).single())).toEqual({ current_km: 40000 });
  expect(await must(admin().from("vehicle_odometer_readings").select("km, previous_km, note").eq("vehicle_id", id).eq("is_correction", true).single()))
    .toEqual({ km: 40000, previous_km: 400000, note: "Correção: Digitei um zero a mais" });
  await context.close();
});

test("CSV respeita a busca e a conta em uso", async ({ browser }) => {
  const u = await createUser("csv");
  await withHistory(u);
  const family = await must((await clientFor(u)).rpc("create_organization", { p_name: "Família CSV", p_kind: "family" }));
  const { page, context } = await login(browser, u);
  await page.goto("/app/historico?q=antiga");
  const filtered = await (await context.request.get((await page.getByRole("link", { name: "Exportar CSV" }).getAttribute("href"))!)).text();
  expect.soft(filtered, "o CSV deve trazer só o que a busca mostrou").not.toContain("SOMA");
  await context.addCookies([{ name: "ec_org", value: family as string, url: required("NEXT_PUBLIC_APP_URL") }]);
  await page.goto("/app/historico");
  await expect(page.getByText("Nenhum registro encontrado")).toBeVisible();
  const empty = await (await context.request.get((await page.getByRole("link", { name: "Exportar CSV" }).getAttribute("href"))!)).text();
  expect.soft(empty, "o CSV não deve misturar contas").not.toContain("Troca de óleo antiga");
  expect((await context.request.get("/api/relatorios/historico.csv?veiculo=abc")).status()).toBe(400);
  await context.close();
});

test("link de histórico: comprador vê sem conta, sem dados sensíveis, e perde o acesso ao revogar", async ({ browser }) => {
  const u = await createUser("share", { name: "Vendedor Sigiloso" });
  const id = await withHistory(u);
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}?aba=historico`);
  await page.getByText("Criar link", { exact: true }).click();
  await page.locator("#share_label").fill("Comprador e2e");
  await page.getByRole("button", { name: "Gerar link" }).click();
  const url = await page.locator("#share_url").inputValue();

  const anon = await (await browser.newContext()).newPage();
  await anon.goto(url);
  await expect(anon.getByRole("heading", { name: "Toyota Corolla" })).toBeVisible();
  await expect(anon.getByText("Troca de óleo antiga")).toBeVisible();
  const html = await anon.content();
  for (const secret of ["QWE4R56", u.email, "Vendedor Sigiloso", "150,50", u.orgId]) expect.soft(html, `vazou ${secret}`).not.toContain(secret);

  await page.reload();
  await expect(page.getByText(/1\s*visualização/)).toBeVisible();
  await page.getByRole("button", { name: "Revogar" }).click();
  await page.getByRole("button", { name: "Revogar link" }).click();
  await expect(page.getByText("Revogado", { exact: true })).toBeVisible();
  await anon.reload();
  await expect(anon.getByText("Troca de óleo antiga")).toHaveCount(0);
  await anon.context().close(); await context.close();
});

test("exportação de dados e CSV trazem tudo, além das 1000 linhas por consulta", async ({ browser }) => {
  const u = await createUser("muitos");
  const id = await createVehicle(u);
  await must(admin().from("maintenance_records").insert(Array.from({ length: 1205 }, (_, i) => ({
    vehicle_id: id, org_id: u.orgId, created_by: u.id, title: `Serviço ${i}`, performed_at: "2025-01-10", km: 1000, performer_type: "self",
  }))).select("id").limit(1));
  const { context } = await login(browser, u);
  const csv = await (await context.request.get("/api/relatorios/historico.csv")).text();
  expect(csv.split("\r\n")).toHaveLength(1206);
  expect(csv).toContain("Por conta própria");
  const data = (await (await context.request.get("/api/me/export")).json()) as { maintenance_records: { id: string }[] };
  expect(new Set(data.maintenance_records.map((r) => r.id)).size).toBe(1205);
  await context.close();
});

test("papel vale na conta dona do veículo, não na conta em uso", async ({ browser }) => {
  const [owner, guest] = await Promise.all([createUser("dona-familia", { plan: "family" }), createUser("convidada")]);
  await addMember(owner.orgId, guest, "manager");
  const id = await createVehicle(owner);
  const catalog = await catalogId("engine_oil");
  await must(admin().from("maintenance_schedules").upsert({ vehicle_id: id, catalog_id: catalog, is_enabled: true, status: "not_configured" }, { onConflict: "vehicle_id,catalog_id" }).select("id"));
  // A conta em uso é a pessoal, em que a convidada é titular.
  const { page, context } = await login(browser, guest);
  await page.goto(`/app/veiculos/${id}?aba=manutencoes`);
  const toggle = page.getByRole("switch").first();
  await expect(toggle).toBeVisible();
  // Rebaixada para leitura com a página ainda aberta: o envio não pode valer.
  await must(admin().from("organization_members").update({ role: "viewer" }).eq("org_id", owner.orgId).eq("user_id", guest.id).select("user_id"));
  await toggle.click();
  await expect(page.getByText("Sem permissão para mudar o plano deste veículo.")).toBeVisible();
  await expect(toggle).toBeChecked();
  const rows = await must(admin().from("maintenance_schedules").select("is_enabled").eq("vehicle_id", id));
  expect((rows as { is_enabled: boolean }[]).every((r) => r.is_enabled)).toBe(true);
  await page.goto(`/app/veiculos/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const name of ["Arquivar veículo", "Atualizar quilometragem"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Editar" })).toHaveCount(0);
  await page.goto(`/app/veiculos/${id}/editar`);
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${id}$`));
  await context.close();
});
