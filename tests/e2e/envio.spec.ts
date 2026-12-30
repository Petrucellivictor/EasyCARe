import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { expect, test, type Page, type Request } from "@playwright/test";
import { admin, catalogId, clientFor, createUser, createVehicle, login, must, type TestUser } from "./support/db";
import { required } from "./support/env";
import { hydrated, watchErrors } from "./support/page";
import { createWorkshop } from "./support/workshop";

/** Limite de corpo das funções da Vercel. */
const HOST_LIMIT = 4.5 * 1024 * 1024;
const MB = 1024 * 1024;
const pdf = (mb: number, name = "laudo.pdf") => ({ name, mimeType: "application/pdf", buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(mb * MB, 0x20), Buffer.from("\n%%EOF\n")]) });

/** Foto pesada, com GPS e uma marca nos metadados. */
async function heavyPhoto(width: number, height: number, quality: number) {
  const noise = Buffer.alloc(width * height * 3);
  for (let i = 0, x = 1; i < noise.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; noise[i] = x >> 16; }
  return sharp(noise, { raw: { width, height, channels: 3 } }).withExif({ IFD0: { Copyright: "SEGREDO" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" } }).jpeg({ quality }).toBuffer();
}

/** Tamanho dos corpos enviados ao app e os envios diretos ao Storage. */
function watchBodies(page: Page) {
  const direct: Request[] = [], posts: Request[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/object/upload/sign/")) direct.push(r);
    else if (r.url().startsWith(required("NEXT_PUBLIC_APP_URL")) && r.method() === "POST") posts.push(r);
  });
  /** O maior corpo enviado ao app, medido pelo navegador. */
  const largest = async () => {
    const sizes = await Promise.all(posts.map(async (r) => (await r.sizes()).requestBodySize));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThan(0);
    return Math.max(...sizes);
  };
  return { largest, direct };
}
const inbox = async (u: TestUser) => (await must(admin().storage.from("upload-inbox").list(u.id))).map((o) => o.name);
const sql = (q: string) => execFileSync("psql", [process.env.E2E_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", "-v", "ON_ERROR_STOP=1", "-qAtc", q], { encoding: "utf8" });

test("registro com foto e PDF que somam mais de 20 MB: nada passa de 4,5 MB no app e o erro não perde os arquivos", async ({ browser }) => {
  test.setTimeout(150_000);
  const [u, item] = await Promise.all([createUser("grande", { plan: "family" }), catalogId("engine_oil")]);
  const id = await createVehicle(u, { current_km: 40000 });
  const photo = await heavyPhoto(3900, 2800, 97);
  const doc = pdf(11);
  expect(photo.length + doc.buffer.length).toBeGreaterThan(20 * MB);
  const { page, context } = await login(browser, u);
  const errors = watchErrors(page);
  const sent = watchBodies(page);
  await page.goto(`/app/veiculos/${id}/registrar?item=${item}`);
  await hydrated(page);
  await page.locator("#title").fill("Revisão com laudo");
  await page.locator("#km").fill("900000");
  await page.locator("#files").setInputFiles([{ name: "motor.jpg", mimeType: "image/jpeg", buffer: photo }, doc]);
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page.getByRole("progressbar", { name: "Envio dos arquivos" })).toBeVisible();
  await expect(page.getByText("muito acima da última registrada")).toBeVisible({ timeout: 60_000 });
  expect(sent.direct).toHaveLength(2);
  expect(await page.locator("#title").inputValue()).toBe("Revisão com laudo");

  // Corrige o campo: os arquivos já estão lá e não vão de novo.
  await page.locator("#km").fill("40100");
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page).toHaveURL(/registrado=1/, { timeout: 60_000 });
  expect(sent.direct).toHaveLength(2);
  expect(await sent.largest()).toBeLessThan(HOST_LIMIT);

  const files = await must(admin().from("maintenance_attachments").select("file_name, storage_path, mime_type, size_bytes").eq("vehicle_id", id).order("file_name"));
  expect(files.map((f) => [f.file_name, f.mime_type])).toEqual([["laudo.pdf", "application/pdf"], ["motor.jpg", "image/jpeg"]]);
  const read = async (path: string) => Buffer.from(await (await must(admin().storage.from("vehicle-files").download(path))).arrayBuffer());
  expect((await read(files[0].storage_path)).equals(doc.buffer)).toBe(true);
  const stored = await read(files[1].storage_path);
  const meta = await sharp(stored).metadata();
  expect([meta.width, meta.height, meta.exif]).toEqual([3900, 2800, undefined]);
  expect(stored.includes("SEGREDO")).toBe(false);
  await expect.poll(() => inbox(u), { message: "a passagem fica vazia" }).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test("arquivo falso é recusado com o nome dele, e nada é gravado", async ({ browser }) => {
  const u = await createUser("falso", { plan: "family" });
  const id = await createVehicle(u);
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}?aba=documentos`);
  await hydrated(page);
  await page.locator("#title").fill("Apólice");
  await page.locator("#file").setInputFiles({ name: "apolice.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(5 * MB, 7) });
  await page.getByRole("button", { name: "Enviar documento" }).click();
  await expect(page.getByText(/apolice\.pdf: Não foi possível ler este arquivo/)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#title")).toHaveValue("Apólice");
  expect(await must(admin().from("vehicle_documents").select("id").eq("vehicle_id", id))).toEqual([]);
  await expect.poll(() => inbox(u)).toEqual([]);

  // O tipo declarado também não vale para o Storage: a URL só aceita os tipos do bucket.
  const api = await clientFor(u);
  const [t] = await must(api.rpc("request_uploads", { p_files: [{ mime: "application/pdf", size: 10 }] })) as { id: string; path: string }[];
  const { signedUrl } = await must(admin().storage.from("upload-inbox").createSignedUploadUrl(t.path));
  expect((await fetch(signedUrl, { method: "PUT", headers: { "Content-Type": "text/html" }, body: "<script>" })).ok).toBe(false);
  expect((await fetch(signedUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: Buffer.alloc(16 * MB) })).ok).toBe(false);
  expect(await inbox(u)).toEqual([]);
  await context.close();
});

test("referência de outra pessoa ou já usada não serve, e ninguém lê a passagem", async ({ browser }) => {
  test.setTimeout(120_000);
  const [u, victim] = await Promise.all([createUser("troca", { plan: "family" }), createUser("vitima")]);
  const id = await createVehicle(u);
  // Arquivo da vítima esperando na passagem.
  const theirs = await clientFor(victim);
  const secret = pdf(5);
  const [t] = await must(theirs.rpc("request_uploads", { p_files: [{ mime: "application/pdf", size: secret.buffer.length }] })) as { id: string; path: string }[];
  const { signedUrl } = await must(admin().storage.from("upload-inbox").createSignedUploadUrl(t.path));
  const put = () => fetch(signedUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: secret.buffer });
  expect((await put()).ok).toBe(true);
  expect((await put()).ok, "a mesma URL não regrava").toBe(false);

  const mine = await clientFor(u);
  for (const api of [mine, theirs]) {
    const box = api.storage.from("upload-inbox");
    expect((await box.download(t.path)).error).toBeTruthy();
    expect((await box.createSignedUrl(t.path, 60)).error).toBeTruthy();
    expect((await box.createSignedUploadUrl(`${victim.id}/novo`)).error).toBeTruthy();
    expect((await box.list(victim.id)).data ?? []).toEqual([]);
    expect((await box.upload(`${victim.id}/solto.pdf`, secret.buffer, { contentType: "application/pdf" })).error).toBeTruthy();
  }

  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}?aba=documentos`);
  await hydrated(page);
  let swap = "";
  const refs: string[] = [];
  await page.exposeFunction("anotarReferencia", (id: string) => { refs.push(id); });
  // Troca a referência dentro da página, como faria quem altera o pedido.
  const tamper = () => page.evaluate((swapTo) => {
    const append = FormData.prototype.append as (this: FormData, name: string, value: string | Blob) => void;
    FormData.prototype.append = function (this: FormData, name: string, value: string | Blob) {
      if (name !== "__envio" || typeof value !== "string") return append.call(this, name, value);
      const ref = JSON.parse(value) as { id: string };
      void (window as unknown as { anotarReferencia: (id: string) => Promise<void> }).anotarReferencia(ref.id);
      return append.call(this, name, JSON.stringify({ ...ref, id: swapTo || ref.id }));
    };
  }, swap);
  const send = async (name: string) => {
    await page.locator("#file").setInputFiles(pdf(5, name));
    await page.getByRole("button", { name: "Enviar documento" }).click();
  };
  await tamper();
  await send("primeiro.pdf");
  await expect(page.getByText("Documento enviado.", { exact: true })).toBeVisible({ timeout: 30_000 });
  const used = refs[0];
  expect(used).toMatch(/^[0-9a-f-]{36}$/);
  for (const [name, ref] of [["alheio.pdf", t.id], ["repetido.pdf", used]]) {
    swap = ref;
    await page.reload();
    await hydrated(page);
    await tamper();
    await send(name);
    await expect(page.getByText("expirou ou já foi usado")).toBeVisible({ timeout: 30_000 });
  }
  expect((await must(admin().from("vehicle_documents").select("title").eq("vehicle_id", id))).map((d) => d.title)).toEqual(["primeiro.pdf"]);
  expect(await inbox(victim), "o arquivo da vítima continua lá").toEqual([t.id]);
  await context.close();
});

test("queda no meio: mostra qual arquivo falhou e a nova tentativa manda só ele", async ({ browser }) => {
  const u = await createUser("queda", { plan: "family" });
  const id = await createVehicle(u);
  const { page, context } = await login(browser, u, { viewport: { width: 360, height: 740 } });
  const sent = watchBodies(page);
  await page.goto(`/app/veiculos/${id}/registrar`);
  await hydrated(page);
  let failed = false;
  await page.route("**/object/upload/sign/**", (route) => {
    if (failed || (Number(route.request().headers()["content-length"]) || (route.request().postDataBuffer()?.length ?? 0)) < 4 * MB) return route.continue();
    failed = true;
    return route.abort("connectionreset");
  });
  await page.locator("#title").fill("Troca de correia");
  await page.locator("#files").setInputFiles([pdf(1, "nota.pdf"), pdf(5, "laudo.pdf")]);
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
  await expect(page.getByText("laudo.pdf: A conexão caiu durante o envio.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("1 arquivo não foi enviado")).toBeVisible();
  expect(await must(admin().from("maintenance_records").select("id").eq("vehicle_id", id))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator("#title")).toHaveValue("Troca de correia");
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page).toHaveURL(/registrado=1/, { timeout: 30_000 });
  expect(sent.direct).toHaveLength(3);
  expect(await must(admin().from("maintenance_attachments").select("id").eq("vehicle_id", id))).toHaveLength(2);
  await context.close();
});

test("oficina, conversa e anúncio usam o mesmo envio direto", async ({ browser }) => {
  test.setTimeout(150_000);
  const [{ owner, id: ws }, u] = await Promise.all([createWorkshop("envio"), createUser("envio-cliente", { plan: "family" })]);
  const vehicle = await createVehicle(u);
  const w = await login(browser, owner);
  const body = watchBodies(w.page);
  await w.page.goto("/app/oficina/perfil");
  await hydrated(w.page);
  const photo = await heavyPhoto(1500, 1100, 95);
  await w.page.locator('input[type="file"][accept*="image"]').first().setInputFiles([1, 2, 3, 4, 5].map((n) => ({ name: `f${n}.jpg`, mimeType: "image/jpeg", buffer: photo })));
  await expect(w.page.getByAltText("Prévia da foto 5")).toBeVisible({ timeout: 30_000 });
  await w.page.getByRole("button", { name: "Enviar fotos" }).click();
  await expect(w.page.getByText("5 fotos adicionadas.")).toBeVisible({ timeout: 60_000 });
  expect(body.direct).toHaveLength(5);
  expect(await body.largest()).toBeLessThan(HOST_LIMIT);
  // As miniaturas usam a rota que confere o acesso, e não uma URL assinada guardada na página.
  const src = await w.page.getByAltText("Foto 1 da oficina").getAttribute("src");
  expect(src).toMatch(/^\/api\/arquivos\?origem=oficina&path=/);
  await expect.poll(() => w.page.getByAltText("Foto 1 da oficina").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await w.page.content()).not.toContain("/object/sign/");

  // Conversa
  const start = new Date(Date.now() + 2 * 86_400_000); start.setUTCMinutes(0, 0, 0);
  await must((await clientFor(u)).from("appointments").insert({ vehicle_id: vehicle, org_id: u.orgId, workshop_id: ws, requested_by: u.id, requested_start: start.toISOString(), contact_name: "Ana" }).select("id"));
  const c = await login(browser, u);
  const mine = watchBodies(c.page);
  await c.page.goto("/app/agendamentos");
  await c.page.getByRole("button", { name: "Conversar" }).click();
  await expect(c.page).toHaveURL(/\/app\/chat\/[0-9a-f-]{36}/);
  await hydrated(c.page);
  await c.page.locator('input[type="file"]').setInputFiles(pdf(6, "orcamento.pdf"));
  await c.page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(c.page.getByRole("log").getByLabel("Enviada")).toBeVisible({ timeout: 30_000 });
  expect(await must(admin().from("chat_messages").select("attachment_name").eq("sender_id", u.id))).toEqual([{ attachment_name: "orcamento.pdf" }]);

  // Documento da verificação do anúncio
  const listing = await must((await clientFor(u)).from("vehicle_listings").insert({ vehicle_id: vehicle, org_id: u.orgId, seller_id: u.id, title: "Gol para vender", price_cents: 4000000, condition: "good", city: "Campinas", state: "SP", contact_name: "Ana", contact_phone: "19999990000" }).select("id").single<{ id: string }>());
  await must(admin().from("listing_photos").insert({ listing_id: listing.id, storage_path: `${listing.id}/a.jpg`, mime_type: "image/jpeg", size_bytes: 10 }).select("id"));
  await c.page.goto(`/app/classificados/meus/${listing.id}`);
  await hydrated(c.page);
  await c.page.locator("#renavam").fill("00891749063");
  await c.page.locator("#chassis").fill("9BWZZZ377VT004251");
  await c.page.locator("#document").setInputFiles(pdf(6, "crlv.pdf"));
  await c.page.getByRole("checkbox", { name: /Declaro que os dados/ }).check();
  await c.page.getByRole("button", { name: "Enviar para análise" }).click();
  await expect(c.page.getByRole("heading", { name: "Em análise" })).toBeVisible({ timeout: 30_000 });
  expect(mine.direct).toHaveLength(2);
  expect(await mine.largest()).toBeLessThan(HOST_LIMIT);
  await expect.poll(() => inbox(u)).toEqual([]);
  await w.context.close(); await c.context.close();
});

test("foto do veículo: a página não guarda URL assinada e quem perde o acesso deixa de ver", async ({ browser }) => {
  const [u, other] = await Promise.all([createUser("miniatura", { plan: "family" }), createUser("miniatura-fora")]);
  const id = await createVehicle(u);
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}/editar`);
  await hydrated(page);
  await page.locator("#photo").setInputFiles({ name: "carro.jpg", mimeType: "image/jpeg", buffer: await heavyPhoto(600, 400, 80) });
  await page.getByRole("button", { name: /Salvar/ }).click();
  await expect(page).toHaveURL(new RegExp(`/app/veiculos/${id}$`), { timeout: 30_000 });
  const img = page.getByAltText(/^Foto de/).first();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(600);
  const src = (await img.getAttribute("src"))!;
  expect(src).toMatch(/^\/api\/arquivos\?path=/);
  expect(await page.content()).not.toContain("/object/sign/");
  const signed = (await context.request.get(src, { maxRedirects: 0 })).headers();
  expect(signed["cache-control"]).toBe("no-store");
  const claims = JSON.parse(Buffer.from(new URL(signed.location).searchParams.get("token")!.split(".")[1], "base64url").toString()) as { iat: number; exp: number };
  expect(claims.exp - claims.iat).toBeLessThanOrEqual(60);
  const b = await login(browser, other);
  expect((await b.context.request.get(src, { maxRedirects: 0 })).status()).toBe(404);
  await context.close(); await b.context.close();
});

test("tarefa diária apaga as sobras com mais de 24 horas", async ({ request }) => {
  const u = await createUser("sobra");
  const store = admin().storage.from("upload-inbox");
  for (const n of ["velho", "novo"]) expect((await store.upload(`${u.id}/${n}`, pdf(0).buffer, { contentType: "application/pdf" })).error).toBeNull();
  sql(`update storage.objects set created_at = now() - interval '25 hours' where bucket_id = 'upload-inbox' and name = '${u.id}/velho'`);
  const res = await request.get("/api/cron/maintenance", { headers: { authorization: `Bearer ${required("CRON_SECRET")}` }, timeout: 60_000 });
  expect(((await res.json()) as { upload_inbox: { removed: number } }).upload_inbox.removed).toBeGreaterThan(0);
  expect(await inbox(u)).toEqual(["novo"]);
});

test("anúncio conta que a quilometragem foi corrigida", async ({ browser }) => {
  const u = await createUser("km-anuncio");
  const id = await createVehicle(u, { current_km: 90000 });
  const api = await clientFor(u);
  expect((await api.rpc("correct_odometer", { p_vehicle: id, p_km: 50000, p_reason: "digitei um zero a mais" })).error).toBeNull();
  const l = await must(api.from("vehicle_listings").insert({ vehicle_id: id, org_id: u.orgId, seller_id: u.id, title: "Gol corrigido", price_cents: 4000000, condition: "good", city: "Campinas", state: "SP", contact_name: "Ana", contact_phone: "19999990000", show_maintenance_history: true }).select("id").single<{ id: string }>());
  const { page, context } = await login(browser, u);
  await page.goto(`/app/classificados/${l.id}`);
  await expect(page.getByText("O vendedor corrigiu a quilometragem deste veículo uma vez.")).toBeVisible();
  await expect(page.getByText(/de 90\.000 km para 50\.000 km/)).toBeVisible();
  await expect(page.getByText("digitei um zero")).toHaveCount(0);
  await context.close();
});
