import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { admin, createUser, day, login, must } from "./support/db";
import { required } from "./support/env";
import { expectNoOverflow } from "./support/page";

/** Responde no lugar do ViaCEP e da BrasilAPI (CEP_BASE_URL e CNPJ_BASE_URL em support/env.ts). */
let server: Server;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const send = (status: number, body: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body)); };
    if (req.url === "/cep/13010000/json/") return send(200, { cep: "13010-000", logradouro: "Rua Barão de Jaguara", bairro: "Centro", localidade: "Campinas", uf: "SP" });
    if (req.url?.startsWith("/cep/")) return send(200, { erro: "true" });
    if (req.url === "/cnpj/12ABC34501DE35") return send(200, { razao_social: "OFICINA DE TESTE LTDA", nome_fantasia: "MECANICA DE TESTE", logradouro: "DAS FLORES", descricao_tipo_de_logradouro: "RUA", numero: "10", bairro: "CENTRO", municipio: "SANTOS", uf: "SP", cep: "11010000", ddd_telefone_1: "1333334444", email: "CONTATO@TESTE.COM" });
    return send(404, { message: "não encontrado" });
  });
  await new Promise<void>((ok) => server.listen(Number(new URL(required("CEP_BASE_URL")).port), "127.0.0.1", ok));
});
test.afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));

test("jet ski: cadastro com inscrição, horas de motor, intervalo e registro de serviço", async ({ browser }) => {
  const u = await createUser("jetski");
  const { page, context } = await login(browser, u, { viewport: { width: 390, height: 844 } });
  await page.goto("/app/veiculos/novo");
  await page.getByText("Jet ski", { exact: true }).click();
  await expect(page.locator("#plate")).toHaveCount(0);
  await page.locator("#make_name").fill("Sea-Doo");
  await page.locator("#model_name").fill("GTI");
  await expect(page.locator("#lista-modelos option[value='GTI SE']")).toHaveCount(1);
  await page.locator("#hull_registration").fill("401-abc12");
  await page.getByLabel(/Horas de motor atuais/).fill("50");
  await page.locator("#weekly_km_avg").fill("2");
  await expectNoOverflow(page);
  await page.getByRole("button", { name: "Cadastrar veículo" }).click();
  await expect(page.getByText("Veículo cadastrado!")).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;
  expect(await must(admin().from("vehicles").select("plate, hull_registration, current_km").eq("id", id).single())).toEqual({ plate: null, hull_registration: "401-ABC12", current_km: 50 });
  await expect(page.getByText("401-ABC12").filter({ visible: true }).first()).toBeVisible();

  await page.goto(`/app/veiculos/${id}?aba=manutencoes`);
  await expect(page.getByText("Turbina: rotor e anel de desgaste")).toBeVisible();
  for (const land of ["Pastilhas de freio dianteiras", "Hélice"]) await expect(page.getByText(land, { exact: true })).toHaveCount(0);
  const row = page.getByRole("listitem").filter({ has: page.getByRole("switch", { name: "Acompanhar Troca de óleo do motor", exact: true }) });
  await row.getByText(/Configurar intervalo/).click();
  await row.getByLabel("A cada (horas de motor)").fill("20"); // valor de teste, não é recomendação
  await row.getByRole("button", { name: "Salvar intervalo" }).click();
  await expect(row.getByText("Intervalo salvo e previsão recalculada.")).toBeVisible();

  await page.goto(`/app/veiculos/${id}/registrar`);
  await page.getByText("Troca de óleo do motor", { exact: true }).click();
  await page.locator("#performed_at").fill(day(-10));
  await page.locator("#km").fill("42");
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page.getByText("Manutenção registrada. O ciclo foi reiniciado")).toBeVisible();
  // 42 + 20 = 62; faltam 12 horas de motor.
  await page.goto(`/app/veiculos/${id}`);
  await expect(page.getByText("em 12 h").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/\d km\b/);
  await page.locator("input#km").fill("49");
  await page.getByRole("button", { name: "Atualizar horas de motor" }).click();
  await expect(page.getByText(/menos que as últimas registradas/)).toBeVisible();
  for (const path of [`/app/veiculos/${id}/viagem`, `/app/veiculos/${id}/checklist`, `/app/veiculos/${id}/imprimir`, "/app", "/app/garagem", "/app/historico"]) {
    await page.goto(path);
    await expect(page.locator("main, .print\\:p-0").first()).toBeVisible();
    await expect(page.getByText(/\d km\b/)).toHaveCount(0);
  }
  await context.close();
});

test("moto elétrica não recebe óleo nem velas e recebe bateria e recarga", async ({ browser }) => {
  const u = await createUser("eletrica");
  const { page, context } = await login(browser, u);
  await page.goto("/app/veiculos/novo");
  await page.getByText("Moto", { exact: true }).click();
  await page.locator("#make_name").fill("Voltz");
  await page.locator("#model_name").fill("EVS");
  await page.locator("#fuel").selectOption("electric");
  await page.locator("#current_km").fill("3000");
  await page.getByRole("button", { name: "Cadastrar veículo" }).click();
  await expect(page.getByText("Veículo cadastrado!")).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;
  await page.goto(`/app/veiculos/${id}?aba=manutencoes`);
  await expect(page.getByText("Tomada e cabo de recarga")).toBeVisible();
  for (const gas of ["Troca de óleo do motor", "Velas de ignição"]) await expect(page.getByText(gas, { exact: true })).toHaveCount(0);
  await page.goto(`/app/veiculos/${id}?aba=abastecimentos`);
  await expect(page.getByRole("button", { name: /recarga/i }).first()).toBeVisible();
  await context.close();
});

test("cadastro da oficina se preenche pelo CNPJ e pelo CEP, sem trocar o que já foi escrito", async ({ browser }) => {
  const u = await createUser("of-rapida");
  const { page, context } = await login(browser, u);
  await page.goto("/app/oficina/cadastro");
  await page.locator("#name").fill("Nome que eu quero");
  await page.locator("#cnpj").pressSequentially("12abc34501de35");
  await expect(page.locator("#cnpj")).toHaveValue("12.ABC.345/01DE-35");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByText("Dados públicos da empresa preenchidos.")).toBeVisible();
  await expect(page.locator("#name")).toHaveValue("Nome que eu quero");
  await expect(page.locator("#legal_name")).toHaveValue("OFICINA DE TESTE LTDA");
  await expect(page.locator("#city")).toHaveValue("Santos");
  await page.locator("#postal_code").fill("99999999");
  await expect(page.getByText("CEP não encontrado.")).toBeVisible();
  await expect(page.locator("#city")).toHaveValue("Santos");
  await page.locator("#postal_code").fill("13010000");
  await expect(page.locator("#street")).toHaveValue("Rua Barão de Jaguara");
  await expect(page.locator("#city")).toHaveValue("Campinas");
  await page.getByLabel("Jet ski", { exact: true }).check();
  await page.getByRole("button", { name: "Enviar cadastro para análise" }).click();
  await expect(page).toHaveURL(/\/app\/oficina\?nova=1/);
  expect(await must(admin().from("workshops").select("cnpj, city, vehicle_types").eq("name", "Nome que eu quero").eq("cnpj", "12ABC34501DE35").single())).toEqual({ cnpj: "12ABC34501DE35", city: "Campinas", vehicle_types: ["jetski"] });
  await admin().from("workshops").update({ cnpj: null }).eq("cnpj", "12ABC34501DE35"); // o CNPJ é único: libera para a próxima execução
  await context.close();
});

test("opções de leitura valem na hora, continuam depois de recarregar e não quebram a tela", async ({ browser }) => {
  const u = await createUser("leitura");
  const { page, context } = await login(browser, u, { viewport: { width: 390, height: 844 } });
  await page.goto("/app/configuracoes#acessibilidade");
  await page.getByLabel("Muito grande").check();
  await page.getByLabel("Alto contraste").check();
  await page.getByLabel("Menos movimento").check();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-text", "larger");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "more");
  await expect(page.getByLabel("Menos movimento")).toBeChecked();
  for (const path of ["/app", "/app/veiculos/novo", "/app/oficina/cadastro"]) { await page.goto(path); await expectNoOverflow(page); }
  await page.goto("/app");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
  await context.close();
});
