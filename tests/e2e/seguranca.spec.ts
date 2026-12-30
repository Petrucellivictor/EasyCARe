import { readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import { admin, clientFor, createUser, createVehicle, login, must, PASSWORD } from "./support/db";
import { required } from "./support/env";
import { watchErrors } from "./support/page";
import { createWorkshop } from "./support/workshop";

/** Violações da política de conteúdo em toda página aberta nesta aba. */
async function watchCsp(page: Page): Promise<string[]> {
  const found: string[] = [];
  await page.exposeFunction("reportCsp", (v: string) => { found.push(v); });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      void (window as unknown as { reportCsp: (v: string) => Promise<void> }).reportCsp(`${location.pathname}: ${e.violatedDirective} ${e.blockedURI} ${e.sample}`);
    });
  });
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) found.push(m.text()); });
  return found;
}
const hydrated = (page: Page) => expect.poll(() => page.evaluate(() => Object.keys(document.querySelector("main a, main button, form") ?? {}).some((k) => k.startsWith("__react")))).toBe(true);

test("política de conteúdo: páginas públicas e login funcionam sem nenhuma violação", async ({ page }) => {
  const u = await createUser("csp-publico");
  const csp = await watchCsp(page);
  const errors = watchErrors(page);
  const nonces = new Set<string>();
  for (const path of ["/", "/", "/termos", "/privacidade", "/anuncios", "/cadastro", "/recuperar-senha"]) {
    const res = await page.goto(path);
    const header = res!.headers()["content-security-policy"];
    expect(header, path).toContain("'strict-dynamic'");
    expect(header.split("; ").find((d) => d.startsWith("script-src"))).not.toContain("unsafe");
    nonces.add(/'nonce-([^']+)'/.exec(header)![1]);
    if (path !== "/termos" && path !== "/privacidade") await hydrated(page);
  }
  expect(nonces.size).toBe(7);
  // Script injetado na página não roda.
  await page.evaluate(() => { const s = document.createElement("div"); s.innerHTML = `<img src="data:," onerror="window.invadiu = true">`; document.body.append(s); });
  await expect.poll(() => csp.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => "invadiu" in window)).toBe(false);
  csp.length = 0; errors.length = 0;
  // A página de "não encontrado" também, mesmo com cara de arquivo de imagem; a imagem de verdade continua abrindo.
  for (const path of ["/nada.png", "/nada.svg", "/anuncios/foto.jpg"]) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(404);
    expect(res.headers()["content-security-policy"], path).toContain("'strict-dynamic'");
  }
  expect((await page.request.get("/icon-192.png")).headers()["content-type"]).toBe("image/png");

  await page.goto("/entrar");
  await page.locator("#email").fill(u.email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.evaluate(() => { localStorage.setItem("ec-theme", "dark"); });
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  expect(csp).toEqual([]);
  expect(errors).toEqual([]);
});

test("política de conteúdo: app, foto do veículo, classificados e conversa ao vivo", async ({ browser }) => {
  test.setTimeout(120_000);
  const [{ owner, id: workshop }, u] = await Promise.all([createWorkshop("csp"), createUser("csp-app", { name: "Lia Política" })]);
  const vehicle = await createVehicle(u);
  const { page, context } = await login(browser, u);
  const csp = await watchCsp(page);
  const errors = watchErrors(page);

  // Foto de 12 MB com GPS: passa pelos limites de tamanho e chega ao armazenamento sem os metadados.
  const noise = Buffer.alloc(3900 * 2800 * 3);
  for (let i = 0, x = 1; i < noise.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; noise[i] = x >> 16; }
  const photo = await sharp(noise, { raw: { width: 3900, height: 2800, channels: 3 } }).withExif({ IFD0: { Copyright: "SEGREDO" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" } }).jpeg({ quality: 97 }).toBuffer();
  expect(photo.length).toBeGreaterThan(10.5 * 1024 * 1024);
  expect(photo.length).toBeLessThan(15 * 1024 * 1024);
  await page.goto(`/app/veiculos/${vehicle}/editar`);
  await page.locator("#photo").setInputFiles({ name: "garagem.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.getByRole("button", { name: /Salvar/ }).click();
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${vehicle}$`), { timeout: 30_000 });
  const { photo_path } = await must(admin().from("vehicles").select("photo_path").eq("id", vehicle).single<{ photo_path: string }>());
  const { data: blob } = await admin().storage.from("vehicle-files").download(photo_path);
  const stored = Buffer.from(await blob!.arrayBuffer());
  const meta = await sharp(stored).metadata();
  expect([meta.width, meta.height, meta.exif]).toEqual([3900, 2800, undefined]);
  expect(stored.includes("SEGREDO")).toBe(false);

  for (const path of ["/app", `/app/veiculos/${vehicle}`, "/app/garagem", "/app/historico", "/app/relatorios", "/app/classificados", "/app/classificados/novo", "/app/oficinas", "/app/assinatura", "/app/configuracoes", "/app/chat"]) {
    await page.goto(path);
    await hydrated(page);
  }
  // Conversa: a mensagem chega pelo Realtime.
  const start = new Date(Date.now() + 2 * 86_400_000); start.setUTCMinutes(0, 0, 0);
  await must((await clientFor(u)).from("appointments").insert({ vehicle_id: vehicle, org_id: u.orgId, workshop_id: workshop, requested_by: u.id, requested_start: start.toISOString(), contact_name: "Lia" }).select("id"));
  await page.goto("/app/agendamentos");
  await page.getByRole("button", { name: "Conversar" }).click();
  await expect(page).toHaveURL(/\/app\/chat\/[0-9a-f-]{36}/);
  await expect(page.locator('[data-connection="live"]')).toBeVisible({ timeout: 15_000 });
  const w = await login(browser, owner);
  await w.page.goto(`/app/oficina/conversas/${page.url().split("/").pop()}`);
  await w.page.getByLabel("Mensagem", { exact: true }).fill("Pode trazer amanhã");
  await w.page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByRole("log").getByText("Pode trazer amanhã")).toBeVisible();
  expect(csp).toEqual([]);
  expect(errors).toEqual([]);
  await w.context.close(); await context.close();
});

/** Monta o link como o serviço de e-mail faz com o modelo do repositório. */
function linkFromTemplate(kind: "confirmation" | "recovery", tokenHash: string, redirectTo: string): string {
  const href = /href="([^"]+)"/.exec(readFileSync(`supabase/templates/${kind}.html`, "utf8"))![1];
  return href.replace(/&amp;/g, "&").replace("{{ .SiteURL }}", required("NEXT_PUBLIC_APP_URL")).replace("{{ .TokenHash }}", tokenHash).replace("{{ .RedirectTo }}", encodeURIComponent(redirectTo));
}

test("modelos de e-mail: confirmar e recuperar a senha funcionam em outro navegador", async ({ browser }) => {
  const app = required("NEXT_PUBLIC_APP_URL");
  const u = await createUser("modelo");
  const fresh = `e2e-${required("E2E_RUN")}-modelo-${u.id.slice(0, 8)}@example.com`;
  const signup = await admin().auth.admin.generateLink({ type: "signup", email: fresh, password: PASSWORD });
  expect(signup.error).toBeNull();
  const a = await (await browser.newContext()).newPage();
  await a.goto(linkFromTemplate("confirmation", signup.data.properties!.hashed_token, `${app}/auth/confirm?next=/app/garagem`));
  await expect(a).toHaveURL(/\/app\/garagem$/);
  const recovery = await admin().auth.admin.generateLink({ type: "recovery", email: u.email });
  const b = await (await browser.newContext()).newPage();
  const link = linkFromTemplate("recovery", recovery.data.properties!.hashed_token, `${app}/auth/confirm?next=/redefinir-senha`);
  await b.goto(link);
  await expect(b).toHaveURL(/\/redefinir-senha$/);
  // O link vale uma vez só.
  const c = await (await browser.newContext()).newPage();
  await c.goto(link);
  await expect(c).toHaveURL(/\/entrar\?erro=link/);
  for (const p of [a, b, c]) await p.context().close();
});

test("push: o servidor só aceita endereços dos serviços oficiais", async ({ browser }) => {
  const u = await createUser("push");
  const { context } = await login(browser, u);
  const send = (endpoint: string) => context.request.post("/api/push/subscribe", { data: { endpoint, keys: { p256dh: "x", auth: "y" } } });
  expect((await send("http://127.0.0.1:54321/rest/v1/")).status()).toBe(400);
  expect((await send("https://169.254.169.254/latest/meta-data")).status()).toBe(400);
  expect((await send(`https://fcm.googleapis.com/fcm/send/${u.id}`)).status()).toBe(200);
  await context.close();
});
