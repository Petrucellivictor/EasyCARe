import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { admin, createUser, day, login, must } from "./support/db";
import { required } from "./support/env";

/**
 * Servidor HTTP que responde no lugar do Asaas, só durante este teste. O app fala com
 * ele pela mesma integração usada em produção (ASAAS_BASE_URL definido em support/env.ts).
 */
interface Sub { id: string; value: number; deleted: boolean }
const gateway = { subs: new Map<string, Sub>(), failDelete: false, seq: 0 };
let server: Server;

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const c of req) raw += String(c);
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

const run = Date.now().toString(36);
const plans = [{ code: `e2e_a_${run}`, name: "Plano A de teste", cents: 1990 }, { code: `e2e_b_${run}`, name: "Plano B de teste", cents: 4990 }];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    void (async () => {
      const url = req.url ?? "";
      const send = (status: number, body: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body)); };
      if (req.headers.access_token !== required("ASAAS_API_KEY")) return send(401, { errors: [{ description: "chave inválida" }] });
      const body = await readBody(req);
      if (req.method === "POST" && url === "/customers") return send(200, { id: `cus_${run}` });
      if (req.method === "POST" && url === "/subscriptions") {
        const id = `sub_${run}_${++gateway.seq}`;
        gateway.subs.set(id, { id, value: Number(body.value), deleted: false });
        return send(200, { id, status: "ACTIVE" });
      }
      const sub = gateway.subs.get(/^\/subscriptions\/([^/]+)/.exec(url)?.[1] ?? "");
      if (!sub) return send(404, { errors: [{ description: "não encontrada" }] });
      if (req.method === "DELETE") {
        if (gateway.failDelete) return send(500, { errors: [{ description: "indisponível" }] });
        sub.deleted = true;
        return send(200, { id: sub.id, deleted: true });
      }
      return send(200, { data: [{ status: "PENDING", invoiceUrl: `${required("NEXT_PUBLIC_APP_URL")}/termos?fatura=${sub.id}` }] });
    })();
  });
  await new Promise<void>((resolve) => { server.listen(Number(new URL(required("ASAAS_BASE_URL")).port), "127.0.0.1", resolve); });
  const free = await must(admin().from("subscription_plans").select("*").eq("code", "free").single<Record<string, unknown>>());
  for (const [i, p] of plans.entries()) {
    const { id: _id, created_at: _c, updated_at: _u, ...base } = free;
    void _id; void _c; void _u;
    await must(admin().from("subscription_plans").insert({ ...base, code: p.code, name: p.name, price_monthly_cents: p.cents, max_vehicles: 50, max_members: 10, sort_order: 900 + i }).select("id"));
  }
});
test.afterAll(async () => {
  await admin().from("subscription_plans").update({ is_active: false, is_public: false }).in("code", plans.map((p) => p.code));
  await new Promise((resolve) => { server.close(resolve); });
});

const hook = (request: APIRequestContext, body: unknown, token = required("ASAAS_WEBHOOK_TOKEN")) =>
  request.post("/api/webhooks/asaas", { data: body, headers: { "asaas-access-token": token } });
const planOf = async (orgId: string) => (await must(admin().rpc("org_current_plan", { p_org: orgId }).single<{ code: string }>())).code;
let ev = 0;
const event = (name: string, sub: string, payment: string, over: Record<string, unknown> = {}) => ({
  id: `evt_${run}_${++ev}`, event: name, dateCreated: `2026-01-01 10:00:${String(ev).padStart(2, "0")}`,
  payment: { id: payment, subscription: sub, status: "RECEIVED", value: 19.9, billingType: "PIX", dueDate: day(), paymentDate: day(), invoiceUrl: "https://example.com/f", ...over },
});

test("contratar, trocar, falhar ao cancelar e cancelar de verdade", async ({ browser, request }) => {
  const u = await createUser("paga");
  const { page, context } = await login(browser, u);
  const hire = async (name: string) => {
    await page.goto("/app/assinatura");
    await page.getByText(`Contratar ${name}`).click();
    const card = page.locator("details[open]");
    await card.getByLabel("CPF ou CNPJ do titular").fill("529.982.247-25");
    await card.getByRole("button", { name: "Ir para pagamento" }).click();
    await expect(page).toHaveURL(/\/termos\?fatura=/);
    return new URL(page.url()).searchParams.get("fatura")!;
  };
  // Contratar de novo sem pagar cancela a primeira tentativa.
  const abandoned = await hire(plans[0].name);
  const first = await hire(plans[0].name);
  expect(gateway.subs.get(abandoned)?.deleted).toBe(true);
  expect(await planOf(u.orgId)).toBe("free");

  // Webhook: token, formato, valor e repetição.
  const paid = event("PAYMENT_RECEIVED", first, `pay_${run}_1`);
  expect((await hook(request, paid, "errado")).status()).toBe(401);
  expect((await hook(request, { id: "x", event: "PAYMENT_RECEIVED", payment: { id: 1 } })).status()).toBe(400);
  expect(await (await hook(request, event("PAYMENT_RECEIVED", first, `pay_${run}_0`, { value: 1 }))).json()).toMatchObject({ result: "amount_mismatch" });
  expect(await planOf(u.orgId)).toBe("free");
  expect(await (await hook(request, { ...paid, id: `evt_${run}_novo`, dateCreated: "2026-01-01 11:00:00" })).json()).toMatchObject({ result: "paid" });
  expect(await (await hook(request, { ...paid, id: `evt_${run}_novo`, dateCreated: "2026-01-01 11:00:00" })).json()).toMatchObject({ result: "duplicate" });
  expect(await planOf(u.orgId)).toBe(plans[0].code);

  // Falha de gravação: 500 para o gateway reenviar, com o motivo guardado e sem marcar como processado.
  const broken = event("PAYMENT_RECEIVED", first, `pay_${run}_x`, { value: 9_000_000 });
  broken.payment.dueDate = "2026-13-45";
  expect((await hook(request, broken)).status()).toBe(500);
  const saved = await must(admin().from("payment_webhook_events").select("processed_at, error").eq("event_id", broken.id).single<{ processed_at: string | null; error: string | null }>());
  expect(saved.processed_at).toBeNull();
  expect(saved.error).toBeTruthy();

  // Troca paga: a antiga é cancelada no gateway depois do pagamento da nova.
  const second = await hire(plans[1].name);
  expect(gateway.subs.get(first)?.deleted).toBe(false);
  expect((await hook(request, event("PAYMENT_CONFIRMED", second, `pay_${run}_2`, { value: 49.9, status: "CONFIRMED" }))).status()).toBe(200);
  await expect.poll(() => gateway.subs.get(first)?.deleted).toBe(true);
  expect(await planOf(u.orgId)).toBe(plans[1].code);
  expect(await (await hook(request, event("PAYMENT_OVERDUE", first, `pay_${run}_3`, { status: "OVERDUE" }))).json()).toMatchObject({ result: "replaced_subscription" });

  // O gateway recusa o cancelamento: o plano não muda e a cobrança segue registrada.
  gateway.failDelete = true;
  await page.goto("/app/assinatura");
  await page.getByRole("button", { name: "Voltar ao Gratuito" }).click();
  await expect(page.getByText("O Asaas não confirmou o cancelamento")).toBeVisible();
  expect(await planOf(u.orgId)).toBe(plans[1].code);
  gateway.failDelete = false;
  await page.getByRole("button", { name: "Voltar ao Gratuito" }).click();
  await expect.poll(() => planOf(u.orgId)).toBe("free");
  expect(gateway.subs.get(second)?.deleted).toBe(true);
  await context.close();
});

test("equipe muda o plano de quem paga: a cobrança para antes", async ({ browser, request }) => {
  const [u, boss] = await Promise.all([createUser("paga-admin"), createUser("financeiro", { staff: "finance" })]);
  const id = `sub_${run}_adm`;
  gateway.subs.set(id, { id, value: 19.9, deleted: false });
  const plan = await must(admin().from("subscription_plans").select("id").eq("code", plans[0].code).single<{ id: string }>());
  await must(admin().from("gateway_checkouts").insert({ gateway_subscription_id: id, gateway_customer_id: "cus", org_id: u.orgId, plan_id: plan.id, billing_cycle: "monthly", amount_cents: 1990 }).select("org_id"));
  expect(await (await hook(request, event("PAYMENT_RECEIVED", id, `pay_${run}_adm`))).json()).toMatchObject({ result: "paid" });

  const { page, context } = await login(browser, boss);
  await page.goto(`/admin/assinaturas?q=${encodeURIComponent(u.email)}`);
  await page.getByRole("combobox", { name: /Plano de/ }).selectOption("family");
  gateway.failDelete = true;
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText("O Asaas não confirmou o cancelamento")).toBeVisible();
  expect(await planOf(u.orgId)).toBe(plans[0].code);
  gateway.failDelete = false;
  await page.getByRole("combobox", { name: /Plano de/ }).selectOption("family");
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect.poll(() => planOf(u.orgId)).toBe("family");
  expect(gateway.subs.get(id)?.deleted).toBe(true);
  await context.close();
});

test("contestação suspende o plano e a tela explica", async ({ browser, request }) => {
  const u = await createUser("contesta");
  const id = `sub_${run}_cb`;
  const plan = await must(admin().from("subscription_plans").select("id").eq("code", plans[0].code).single<{ id: string }>());
  await must(admin().from("gateway_checkouts").insert({ gateway_subscription_id: id, gateway_customer_id: "cus", org_id: u.orgId, plan_id: plan.id, billing_cycle: "monthly", amount_cents: 1990 }).select("org_id"));
  await hook(request, event("PAYMENT_CONFIRMED", id, `pay_${run}_cb`, { status: "CONFIRMED" }));
  expect(await planOf(u.orgId)).toBe(plans[0].code);
  await hook(request, event("PAYMENT_CHARGEBACK_REQUESTED", id, `pay_${run}_cb`, { status: "CHARGEBACK_REQUESTED" }));
  expect(await planOf(u.orgId)).toBe("free");
  const { page, context } = await login(browser, u);
  await page.goto("/app/assinatura");
  await expect(page.getByText("O plano pago está suspenso")).toBeVisible();
  await context.close();
});
