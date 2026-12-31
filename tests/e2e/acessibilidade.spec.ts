import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { admin, clientFor, createUser, createVehicle, login, must } from "./support/db";
import { openOk } from "./support/page";
import { createWorkshop } from "./support/workshop";

// WCAG 2.1 AA (CLAUDE.md, seção 4), no celular, nos temas claro e escuro. Só verificação automática: não substitui leitor de tela.
const PHONE = { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" as const };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function check(page: Page, paths: readonly string[]) {
  for (const path of paths) {
    await openOk(page, path);
    await expect(page.getByText("Buscando horários…")).toHaveCount(0); // a agenda chega depois: medir no meio da troca de cor erra
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null)))); // cor no meio da transição mede errado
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
    [owner, ["", "/solicitacoes", "/agenda", "/os", "/os/nova", "/conversas", "/garantias", "/clientes", "/servicos", "/veiculos", "/relatorios", "/equipe", "/perfil"].map((p) => `/app/oficina${p}`)],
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
