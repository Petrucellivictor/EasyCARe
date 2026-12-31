import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addMember, catalogId, clientFor, createUser, createVehicle, day, login, must, uniquePlate } from "./support/db";
import { expectNoOverflow, hydrated } from "./support/page";

const PHONE = { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" as const };
const OIL = "Troca de óleo do motor";
const AIR = "Filtro de ar do motor";
const steps = (page: Page) => page.getByRole("region", { name: "Primeiros passos" });

/** WCAG 2.1 AA (automática) e largura, nos dois temas, no estado em que a tela está. */
async function checkScreen(page: Page, label: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${label} (${colorScheme})`).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`${label}-${colorScheme}.png`), fullPage: true });
  }
  await expectNoOverflow(page, label);
}

test("conta nova chega à primeira previsão pelos primeiros passos", async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, context } = await login(browser, await createUser("passos"), PHONE);
  await page.goto("/app");
  await expect(page.getByText("Cadastre o veículo, informe os intervalos do manual e a última troca.")).toBeVisible();
  await expect(steps(page)).toContainText("0 de 3 feitos");
  await expect(steps(page).getByRole("link")).toHaveCount(1); // os outros passos dependem do veículo
  await checkScreen(page, "inicio-vazio");

  await steps(page).getByRole("link", { name: /Cadastre o veículo/ }).click();
  await page.locator("#make_name").fill("Fiat");
  await page.locator("#model_name").fill("Argo");
  await page.locator("#plate").fill(uniquePlate());
  await page.locator("#current_km").fill("45000");
  await page.locator("#weekly_km_avg").fill("700");
  await page.locator('form button[type="submit"]', { hasText: /cadastrar/i }).click();
  await expect(page.getByText("Veículo cadastrado!")).toBeVisible();

  await page.goto("/app");
  await expect(steps(page)).toContainText("1 de 3 feitos");
  await steps(page).getByRole("link", { name: /Informe o primeiro intervalo/ }).click();
  const row = page.getByRole("listitem").filter({ has: page.getByRole("switch", { name: `Acompanhar ${OIL}`, exact: true }) });
  await row.getByText("Configurar intervalo").click();
  await expect(row.getByLabel("A cada (km)")).toHaveValue(""); // o app não sugere intervalo
  await row.getByLabel("A cada (km)").fill("5000");
  await row.getByRole("button", { name: "Salvar intervalo" }).click();
  await expect(row.getByText("Intervalo salvo e previsão recalculada.")).toBeVisible();
  await expect(row.getByRole("link", { name: /Registrar a última vez/ })).toBeVisible();
  await page.reload(); // bloco recolhido: o link continua à vista
  await expect(row.getByRole("link", { name: /Registrar a última vez/ })).toBeVisible();

  await page.goto("/app");
  await expect(steps(page)).toContainText("2 de 3 feitos");
  await checkScreen(page, "inicio-passo-3");
  await steps(page).getByRole("link", { name: /Registre a última vez/ }).click();
  await expect(page.getByRole("checkbox", { name: OIL })).toBeChecked();
  await expect(page.locator("#title")).toHaveValue(OIL);
  await page.locator("#performed_at").fill(day(-5));
  await page.locator("#km").fill("44000");
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page.getByText(`O ciclo foi reiniciado e a previsão foi recalculada: ${OIL}.`)).toBeVisible();

  await page.goto("/app");
  await expect(page.getByText("Próxima manutenção")).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await context.close();
});

test("título digitado não some ao marcar itens, e a mensagem segue o resultado", async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await createUser("titulo");
  const id = await createVehicle(u);
  const air = await catalogId("air_filter");
  const { page, context } = await login(browser, u, PHONE);
  const register = `/app/veiculos/${id}/registrar`;
  const send = () => page.getByRole("button", { name: "Registrar manutenção" }).click();
  const title = page.locator("#title");

  await page.goto(register);
  await hydrated(page);
  await page.getByText(OIL, { exact: true }).click();
  await expect(title).toHaveValue(OIL); // sugestão enquanto ninguém escreveu
  await title.fill("Revisão dos 40.000 km");
  await page.getByText(AIR, { exact: true }).click();
  await page.getByText(OIL, { exact: true }).click();
  await expect(title).toHaveValue("Revisão dos 40.000 km");
  const chip = page.locator("label", { has: page.getByRole("checkbox", { name: AIR }) });
  expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole("checkbox", { name: AIR }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expect(chip).toHaveCSS("outline-style", "solid");
  await checkScreen(page, "registrar");

  // Item sem intervalo: diz o que falta e leva direto ao formulário daquele item, já aberto.
  await send();
  await expect(page.getByRole("heading", { name: "Revisão dos 40.000 km" })).toBeVisible();
  await expect(page.getByText(`Ainda sem previsão, porque falta o intervalo do manual: ${AIR}.`)).toBeVisible();
  await expect(page.getByText("O ciclo foi reiniciado")).toHaveCount(0);
  await checkScreen(page, "sem-intervalo");
  await page.getByRole("link", { name: "Configurar intervalo" }).click();
  await expect(page).toHaveURL(new RegExp(`item=${air}`));
  const row = page.locator(`#item-${air}`);
  await expect(row.getByLabel("A cada (km)")).toBeVisible();
  await checkScreen(page, "plano-item-aberto");
  await row.getByLabel("A cada (km)").fill("10000");
  await row.getByRole("button", { name: "Salvar intervalo" }).click();
  await expect(row.getByText("Intervalo salvo e previsão recalculada.")).toBeVisible();

  // Serviço mais antigo que o último: a contagem não recomeça.
  await page.goto(`${register}?item=${air}`);
  await page.locator("#performed_at").fill(day(-90));
  await page.locator("#km").fill("35000");
  await send();
  await expect(page.getByText(`A contagem continua pelo serviço mais recente: ${AIR}.`)).toBeVisible();

  // Sem item.
  await page.goto(register);
  await title.fill("Lavagem completa");
  await send();
  await expect(page.getByText("Nenhum item do plano foi marcado, por isso as previsões não mudaram.")).toBeVisible();
  await expect(page.getByText("O ciclo foi reiniciado")).toHaveCount(0);
  await context.close();
});

test("motorista não vê os primeiros passos nem o link de configurar", async ({ browser }) => {
  const [owner, driver] = await Promise.all([createUser("passos-dono", { plan: "fleet" }), createUser("passos-motorista")]);
  const id = await createVehicle(owner);
  await addMember(owner.orgId, driver, "driver");
  const { page, context } = await login(browser, driver);
  await context.addCookies([{ name: "ec_org", value: owner.orgId, url: process.env.NEXT_PUBLIC_APP_URL! }]);
  await must((await clientFor(owner)).rpc("assign_vehicle_driver", { p_vehicle: id, p_user: driver.id, p_primary: true, p_starts_on: day() }));
  await page.goto("/app");
  await expect(page.getByText("Gol").first()).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await page.goto(`/app/veiculos/${id}/registrar`);
  await page.getByText(OIL, { exact: true }).click();
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page.getByText("Peça a quem gerencia a conta para configurar.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Configurar intervalo" })).toHaveCount(0);
  await context.close();
});
