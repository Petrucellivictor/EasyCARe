import { expect, test } from "@playwright/test";
import { admin, createUser, createVehicle, login, must } from "./support/db";
import { expectNoOverflow, openOk, watchErrors } from "./support/page";
import { createWorkshop } from "./support/workshop";

const PHONE = { viewport: { width: 390, height: 844 } };
const APP = ["", "/garagem", "/manutencoes", "/historico", "/oficinas", "/agendamentos", "/chat", "/classificados", "/classificados?aba=meus", "/classificados/novo", "/classificados/comparar",
  "/frota", "/relatorios", "/notificacoes", "/conta", "/assinatura", "/configuracoes", "/veiculos/novo", "/oficina/cadastro"];
const VEHICLE = ["?aba=visao", "?aba=manutencoes", "?aba=prazos", "?aba=abastecimentos", "?aba=historico", "?aba=despesas", "?aba=documentos", "?aba=especificacoes",
  "/editar", "/registrar", "/checklist", "/viagem", "/assistente", "/imprimir"];
const WORKSHOP = ["", "/solicitacoes", "/agenda", "/os", "/os/nova", "/conversas", "/garantias", "/clientes", "/servicos", "/veiculos", "/relatorios", "/equipe", "/perfil"];
const FLEET = ["", "/motoristas", "/auditoria", "/integracoes", "/integracoes/documentacao"];
const ADMIN = ["", "/usuarios", "/assinaturas", "/planos", "/oficinas", "/moderacao", "/classificados", "/notificacoes", "/relatorios", "/catalogo", "/veiculos", "/intervalos", "/auditoria", "/configuracao"];

// Todas as páginas em 390 px: abrem, têm título, não rolam para o lado e não geram erro no console.
test("páginas públicas no celular", async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  const errors = watchErrors(page);
  for (const path of ["/", "/anuncios", "/anuncios/comparar", "/termos", "/privacidade", "/entrar", "/cadastro", "/recuperar-senha"]) {
    await openOk(page, path);
    await expectNoOverflow(page, path);
  }
  expect(errors).toEqual([]);
  await page.context().close();
});

test("páginas do proprietário e do veículo no celular", async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await createUser("paginas");
  const id = await createVehicle(u, { current_km: 1_234_567 });
  const { page, context } = await login(browser, u, PHONE);
  const errors = watchErrors(page);
  for (const path of [...APP.map((p) => `/app${p}`), ...VEHICLE.map((p) => `/app/veiculos/${id}${p}`)]) {
    await openOk(page, path);
    await expectNoOverflow(page, path);
  }
  expect(errors).toEqual([]);
  await context.close();
});

test("nomes longos não fazem a página rolar para o lado", async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await createUser("nomes", { name: "Maria Fernanda de Albuquerque Nascimento" });
  const id = await createVehicle(u, { make_name: "Mercedes-Benz", model_name: "Classe C 180 Avantgarde Coupé" });
  const { owner, id: ws } = await createWorkshop("nomes-of");
  await must(admin().from("workshops").update({ name: "Auto Center e Retífica de Motores Nossa Senhora Aparecida do Norte" }).eq("id", ws).select("id"));
  for (const [user, paths] of [[u, [...APP.map((p) => `/app${p}`), ...VEHICLE.map((p) => `/app/veiculos/${id}${p}`)]], [owner, WORKSHOP.map((p) => `/app/oficina${p}`)]] as const) {
    const { page, context } = await login(browser, user, PHONE);
    for (const path of paths) {
      await openOk(page, path);
      await expectNoOverflow(page, path);
    }
    await context.close();
  }
});

test("páginas da oficina e da frota no celular", async ({ browser }) => {
  test.setTimeout(120_000);
  const [{ owner }, fleet] = await Promise.all([createWorkshop("paginas-of"), createUser("paginas-frota", { plan: "fleet_pro" })]);
  await createVehicle(fleet);
  for (const [user, base, paths] of [[owner, "/app/oficina", WORKSHOP], [fleet, "/app/frota", FLEET]] as const) {
    const { page, context } = await login(browser, user, PHONE);
    const errors = watchErrors(page);
    for (const p of paths) {
      await openOk(page, base + p);
      expect.soft(new URL(page.url()).pathname, `${base}${p} não deve redirecionar`).toBe(base + p);
      await expectNoOverflow(page, base + p);
    }
    expect(errors).toEqual([]);
    await context.close();
  }
});

test("administração abre para super_admin e é negada aos demais", async ({ browser }) => {
  test.setTimeout(120_000);
  const [boss, common] = await Promise.all([createUser("admin", { staff: "super_admin" }), createUser("comum")]);
  const a = await login(browser, boss, PHONE);
  const errors = watchErrors(a.page);
  for (const p of ADMIN) {
    await openOk(a.page, `/admin${p}`);
    expect.soft(new URL(a.page.url()).pathname).toBe(`/admin${p}`);
    await expectNoOverflow(a.page, `/admin${p}`);
  }
  expect(errors).toEqual([]);
  await a.context.close();
  const b = await login(browser, common);
  for (const p of ADMIN) {
    await b.page.goto(`/admin${p}`);
    expect.soft(new URL(b.page.url()).pathname, `/admin${p} deve ser negado`).toBe("/app");
  }
  await b.context.close();
});

test("manifesto do app instalável é válido", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.status()).toBe(200);
  const m = await res.json() as { name: string; start_url: string; display: string; icons: { src: string; sizes: string; type: string; purpose?: string }[] };
  expect(m.name).toContain("EasyCAR");
  expect(m.display).toBe("standalone");
  expect(m.icons.some((i) => i.sizes === "192x192") && m.icons.some((i) => i.sizes === "512x512") && m.icons.some((i) => i.purpose?.includes("maskable"))).toBe(true);
  for (const src of [m.start_url, ...m.icons.map((i) => i.src)]) expect.soft((await request.get(src)).status(), src).toBe(200);
});

test("endereço inexistente mostra página em português com caminho de volta", async ({ page }) => {
  expect((await page.goto("/endereco-que-nao-existe"))?.status()).toBe(404);
  await expect(page.getByText("This page could not be found.")).toHaveCount(0);
  await expect(page.getByRole("link").first()).toBeVisible();
});
