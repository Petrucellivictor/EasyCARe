import { createHash, randomBytes, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { admin, clientFor, createUser, createVehicle, login, must, uniquePlate } from "./support/db";
import { openOk, setTheme } from "./support/page";
import { createWorkshop } from "./support/workshop";

// WCAG 2.1 AA (CLAUDE.md, seção 4), no celular, nos temas claro e escuro. Só verificação automática: não substitui leitor de tela.
const PHONE = { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" as const };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function check(page: Page, paths: readonly string[]) {
  for (const path of paths) {
    await openOk(page, path);
    await expect(page.getByText("Buscando horários…")).toHaveCount(0); // a agenda chega depois: medir no meio da troca de cor erra
    for (const colorScheme of ["light", "dark"] as const) {
      await setTheme(page, colorScheme);
      const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} · ${n.any[0]?.message ?? n.all[0]?.message ?? n.none[0]?.message ?? v.help}`));
      expect.soft(found, `${path} (${colorScheme})`).toEqual([]);
    }
  }
}

test("acessibilidade: páginas públicas", async ({ browser }) => {
  const context = await browser.newContext(PHONE);
  await check(await context.newPage(), ["/", "/anuncios", "/anuncios/comparar", "/termos", "/privacidade", "/entrar", "/cadastro", "/recuperar-senha"]);
  await context.close();
});

// A conta de demonstração tem veículos, manutenções em vários estados, prazos e abastecimentos.
const demo = { email: "demo@easycare.local" };
const DEMO_PASSWORD = "Demo12345678";

test("acessibilidade: proprietário", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page, context } = await login(browser, demo, PHONE, DEMO_PASSWORD);
  await check(page, ["", "/garagem", "/manutencoes", "/historico", "/oficinas", "/agendamentos", "/chat", "/classificados", "/classificados/novo", "/relatorios", "/notificacoes", "/conta", "/assinatura", "/configuracoes", "/veiculos/novo", "/oficina/cadastro"].map((p) => `/app${p}`));
  await context.close();
});

test("acessibilidade: veículo", async ({ browser }) => {
  test.setTimeout(150_000);
  const { id } = await must(admin().from("vehicles").select("id").eq("is_demo", true).eq("vehicle_type", "car").limit(1).single<{ id: string }>());
  const { page, context } = await login(browser, demo, PHONE, DEMO_PASSWORD);
  await check(page, ["?aba=visao", "?aba=manutencoes", "?aba=prazos", "?aba=abastecimentos", "?aba=historico", "?aba=despesas", "?aba=documentos", "?aba=especificacoes", "/editar", "/registrar", "/checklist", "/viagem", "/assistente", "/imprimir"].map((p) => `/app/veiculos/${id}${p}`));
  await context.close();
});

test("acessibilidade: oficina e frota", async ({ browser }) => {
  test.setTimeout(150_000);
  const [{ owner }, fleet] = await Promise.all([createWorkshop("a11y-of"), createUser("a11y-frota", { plan: "fleet_pro" })]);
  for (const [user, paths] of [
    [owner, ["", "/solicitacoes", "/agenda", "/agenda/novo", "/os", "/os/nova", "/conversas", "/garantias", "/clientes", "/clientes/novo", "/servicos", "/veiculos", "/relatorios", "/equipe", "/perfil"].map((p) => `/app/oficina${p}`)],
    [fleet, ["", "/motoristas", "/auditoria", "/integracoes", "/integracoes/documentacao"].map((p) => `/app/frota${p}`)],
  ] as const) {
    const { page, context } = await login(browser, user, PHONE);
    await check(page, paths);
    await context.close();
  }
});

test("acessibilidade: administração", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page, context } = await login(browser, await createUser("a11y-admin", { staff: "super_admin" }), PHONE);
  await check(page, ["", "/usuarios", "/assinaturas", "/planos", "/oficinas", "/moderacao", "/classificados", "/notificacoes", "/relatorios", "/catalogo", "/veiculos", "/intervalos", "/auditoria", "/configuracao"].map((p) => `/admin${p}`));
  await context.close();
});

test("acessibilidade: ordem de serviço, conversa e menu do computador", async ({ browser }) => {
  test.setTimeout(150_000);
  const [ws, person] = await Promise.all([createWorkshop("a11y-os"), createUser("a11y-cliente")]);
  const vehicle = await createVehicle(person);
  const [api, shop] = await Promise.all([clientFor(person), clientFor(ws.owner)]);
  await must(api.from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "history", granted_by: person.id }).select("id"));
  const so = (await must(shop.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Barulho ao frear" }))) as string;
  const chat = (await must(api.rpc("open_conversation", { p_so: so }))) as string;
  await must(api.from("chat_messages").insert({ conversation_id: chat, sender_id: person.id, kind: "text", body: "Bom dia, alguma novidade?" }).select("id"));
  await must(shop.from("service_order_items").insert({ service_order_id: so, kind: "labor", description: "Revisão dos freios", unit_price_cents: 10000 }).select("id"));
  await must(admin().from("service_order_payments").insert({ service_order_id: so, workshop_id: ws.id, amount_cents: 5000, method: "pix", paid_on: "2027-01-02", request_key: randomUUID() }).select("id"));
  await must(shop.from("service_orders").update({ status: "awaiting_approval" }).eq("id", so).select("id"));
  for (const [user, paths, wide] of [
    [person, [`/app/agendamentos/os/${so}`, `/app/chat/${chat}`, `/app/oficinas/${ws.id}`], ["/app", "/app/relatorios"]],
    [ws.owner, [`/app/oficina/os/${so}`, "/app/oficina/os", `/app/oficina/conversas/${chat}`], ["/app/oficina", `/app/oficina/os/${so}`]],
  ] as const) {
    const { page, context } = await login(browser, user, PHONE);
    await check(page, paths);
    await page.setViewportSize({ width: 1280, height: 900 });
    await check(page, wide);
    await context.close();
  }
});

test("acessibilidade: cliente sem o app, OS com link e página pública", async ({ browser }) => {
  test.setTimeout(150_000);
  const ws = await createWorkshop("a11y-balcao");
  const shop = await clientFor(ws.owner);
  const vehicle = (await must(shop.rpc("register_walk_in", { p_ws: ws.id, p_customer: null, p_name: "Maria Souza", p_phone: "(11) 91234-5678", p_email: null, p_vehicle: { vehicle_type: "car", make_name: "Fiat", model_name: "Uno", plate: uniquePlate(), current_km: 50000 } }))) as string;
  const so = (await must(shop.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 50000, p_requested: "Revisão" }))) as string;
  await must(shop.from("service_order_items").insert({ service_order_id: so, kind: "labor", description: "Revisão dos freios", unit_price_cents: 10000 }).select("id"));
  await must(admin().from("service_order_payments").insert({ service_order_id: so, workshop_id: ws.id, amount_cents: 5000, method: "pix", paid_on: "2027-01-02", request_key: randomUUID() }).select("id"));
  const token = randomBytes(32).toString("base64url");
  await must(shop.rpc("create_order_link", { p_so: so, p_token_hash: createHash("sha256").update(token).digest("hex") }));
  const { id: customer } = await must(admin().from("workshop_customers").select("id").eq("workshop_id", ws.id).single<{ id: string }>());
  const [part] = await must(shop.from("workshop_parts").insert({ workshop_id: ws.id, name: "Filtro de óleo", brand: "Marca A", min_quantity: 2 }).select("id").returns<{ id: string }[]>());
  await must(shop.rpc("move_part", { p_part: part.id, p_kind: "in", p_quantity: 1, p_key: randomUUID() }));
  const { page, context } = await login(browser, ws.owner, PHONE);
  await check(page, [`/app/oficina/os/${so}`, "/app/oficina/recebimentos", "/app/oficina/recebimentos?aba=recebidos", "/app/oficina/pecas", `/app/oficina/pecas/${part.id}`, `/app/oficina/clientes/${customer}`, `/app/oficina/clientes/novo?cliente=${customer}`, `/app/oficina/agenda/novo?veiculo=${vehicle}`]);
  await context.close();
  const visitor = await browser.newContext(PHONE);
  await check(await visitor.newPage(), [`/os/${token}`]);
  await visitor.close();
});
