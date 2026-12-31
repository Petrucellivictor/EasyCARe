import { expect, test, type Page } from "@playwright/test";
import { admin, catalogId, clientFor, createUser, createVehicle, day, login, must, type TestUser } from "./support/db";
import { expectNoOverflow, hydrated, openOk } from "./support/page";
import { totp } from "./support/totp";
import { createWorkshop } from "./support/workshop";

// Alvo de toque de 44 px no celular (CLAUDE.md, seção 4).
const PHONE = { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" as const };

/** Alvos à vista com menos de 44 px. Fica de fora só o link no meio de um texto corrido. */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const MIN = 43.5; // folga para arredondamento
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=tab], [role=radio], [role=checkbox]")) {
      if (el.closest("nextjs-portal") || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const label = el instanceof HTMLInputElement && ["checkbox", "radio", "file"].includes(el.type) ? el.closest("label") ?? el.labels?.[0] : null;
      const own = el.getBoundingClientRect();
      const after = getComputedStyle(el, "::after"); // link esticado sobre o cartão inteiro
      const stretched = after.position === "absolute" && after.content !== "none" ? [{ width: parseFloat(after.width) || 0, height: parseFloat(after.height) || 0 }] : [];
      const boxes: { width: number; height: number }[] = [own, ...stretched, ...(label ? [label.getBoundingClientRect()] : [])];
      if (boxes.every((b) => b.width <= 1 || b.height <= 1)) continue; // só para leitor de tela
      if (boxes.some((b) => b.width >= MIN && b.height >= MIN)) continue;
      const around = [...(el.parentElement?.childNodes ?? [])].some((n) => n !== el && n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 1);
      if (el.tagName === "A" && getComputedStyle(el).display === "inline" && around) continue;
      const name = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50) || el.id || el.getAttribute("name");
      found.push(`${el.tagName.toLowerCase()} "${name}" ${Math.round(own.width)}x${Math.round(own.height)}`);
    }
    return [...new Set(found)];
  });
}

async function check(page: Page, paths: readonly string[]) {
  for (const path of paths) {
    await openOk(page, path);
    await expect(page.getByText("Buscando horários…")).toHaveCount(0);
    expect.soft(await smallTargets(page), path).toEqual([]);
    await expectNoOverflow(page, path);
  }
}

async function addRecord(u: TestUser, vehicle: string) {
  const { id } = await must(admin().from("maintenance_records").insert({ vehicle_id: vehicle, org_id: u.orgId, created_by: u.id, title: "Troca de óleo", performed_at: day(-10), km: 39000, performer_type: "self" }).select("id").single<{ id: string }>());
  await must(admin().from("maintenance_attachments").insert(["nota.pdf", "comprovante-da-oficina-com-um-nome-de-arquivo-bem-comprido-2026.pdf"].map((file_name, i) => ({
    record_id: id, vehicle_id: vehicle, org_id: u.orgId, doc_type: "invoice", file_name, storage_path: `${u.orgId}/${vehicle}/${id}-${i}.pdf`, mime_type: "application/pdf", size_bytes: 10,
  }))).select("id"));
}

test("alvos de 44 px: proprietário", async ({ browser }) => {
  test.setTimeout(180_000);
  const u = await createUser("alvos", { plan: "family" });
  const car = await createVehicle(u);
  await createVehicle(u, { model_name: "Polo" });
  await addRecord(u, car);
  await must(admin().from("maintenance_schedules").upsert({ vehicle_id: car, catalog_id: await catalogId("engine_oil"), is_enabled: true, status: "needs_baseline" }, { onConflict: "vehicle_id,catalog_id" }).select("id"));
  const { page, context } = await login(browser, u, PHONE);
  await check(page, [
    "/app", "/app/garagem", "/app/manutencoes", "/app/manutencoes?filtro=configurar", "/app/historico", "/app/relatorios", "/app/notificacoes",
    "/app/oficinas", "/app/agendamentos", "/app/chat", "/app/conta", "/app/configuracoes", "/app/assinatura", "/app/veiculos/novo",
    "/app/classificados", "/app/classificados?q=gol&tipo=car&uf=SP&anoMin=2015&precoMax=90000", "/app/classificados/novo", "/anuncios?q=gol&uf=SP",
    ...["?aba=visao", "?aba=manutencoes", "?aba=prazos", "?aba=abastecimentos", "?aba=historico", "?aba=despesas", "?aba=documentos", "?aba=especificacoes", "/registrar", "/checklist", "/editar", "/viagem", "/assistente"].map((p) => `/app/veiculos/${car}${p}`),
  ]);
  await context.close();
});

test("alvos de 44 px: oficina", async ({ browser }) => {
  test.setTimeout(180_000);
  const [ws, person] = await Promise.all([createWorkshop("alvos-of"), createUser("alvos-cliente")]);
  const vehicle = await createVehicle(person);
  const [api, shop] = await Promise.all([clientFor(person), clientFor(ws.owner)]);
  await must(api.from("vehicle_access_grants").insert({ vehicle_id: vehicle, workshop_id: ws.id, scope: "history", granted_by: person.id }).select("id"));
  const so = (await must(shop.rpc("open_service_order", { p_ws: ws.id, p_vehicle: vehicle, p_appointment: null, p_entry_km: 40000, p_requested: "Barulho ao frear" }))) as string;
  await must(admin().from("workshop_customers").update({ phone: "11999990000" }).eq("workshop_id", ws.id).select("id"));
  const { page, context } = await login(browser, ws.owner, PHONE);
  await check(page, ["", "/solicitacoes", "/agenda", "/os", "/os/nova", `/os/${so}`, "/conversas", "/garantias", "/clientes", "/servicos", "/veiculos", "/relatorios", "/equipe", "/perfil"].map((p) => `/app/oficina${p}`));
  await context.close();
});

test("alvos de 44 px: autenticador ativo nas configurações", async ({ browser }) => {
  const u = await createUser("alvos-mfa");
  const { page, context } = await login(browser, u, PHONE);
  await page.goto("/app/configuracoes");
  await page.getByRole("button", { name: "Ativar verificação em duas etapas" }).click();
  const secret = /Chave manual: (\S+)/.exec(await page.getByText("Chave manual:").innerText())![1];
  await page.getByLabel("Código", { exact: true }).fill(totp(secret));
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Remover", exact: true })).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
  await context.close();
});

test("chave do plano volta ao valor anterior e avisa quando não grava", async ({ browser }) => {
  const u = await createUser("chave");
  const id = await createVehicle(u);
  await must(admin().from("maintenance_schedules").upsert({ vehicle_id: id, catalog_id: await catalogId("engine_oil"), is_enabled: true, status: "not_configured" }, { onConflict: "vehicle_id,catalog_id" }).select("id"));
  const { page, context } = await login(browser, u, PHONE);
  await page.goto(`/app/veiculos/${id}?aba=manutencoes`);
  await hydrated(page);
  const toggle = page.getByRole("switch").first();
  const enabled = async () => ((await must(admin().from("maintenance_schedules").select("is_enabled").eq("vehicle_id", id))) as { is_enabled: boolean }[]).every((r) => r.is_enabled);

  await page.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue())); // sem conexão
  await toggle.click();
  await expect(page.getByText("Não foi possível salvar. Confira a conexão e tente de novo.")).toBeVisible();
  await expect(toggle).toBeChecked();
  await page.unroute("**/*");

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText(/Não foi possível salvar/)).toHaveCount(0);
  await expect.poll(enabled).toBe(false);
  await context.close();
});
