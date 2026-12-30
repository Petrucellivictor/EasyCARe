import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { admin, createUser, day, login, must } from "./support/db";
import { required } from "./support/env";
import { expectNoOverflow } from "./support/page";

/**
 * Servidor HTTP que responde no lugar do Asaas, só durante este teste. O app fala com
 * ele pela mesma integração usada em produção (ASAAS_BASE_URL definido em support/env.ts).
 */
interface Sub { id: string; value: number; deleted: boolean; ref?: string; due?: string }
/** loseAnswer: cria a assinatura e derruba a conexão, como num tempo esgotado. failList: a busca pela referência também falha. */
const gateway = { subs: new Map<string, Sub>(), failDelete: false, loseAnswer: false, failList: false, seq: 0,
  /** Pedidos de devolução recebidos e como responder a eles. */
  refunds: [] as { path: string; body: Record<string, unknown> }[], refundAnswer: "ok" as "ok" | "no_balance" | "lost", payments: new Map<string, string>() };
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
        gateway.subs.set(id, { id, value: Number(body.value), deleted: false, ref: String(body.externalReference), due: String(body.nextDueDate) });
        if (gateway.loseAnswer) return void req.socket.destroy();
        return send(200, { id, status: "ACTIVE" });
      }
      if (req.method === "GET" && url.startsWith("/subscriptions?")) {
        if (gateway.failList) return send(500, { errors: [{ description: "indisponível" }] });
        const ref = new URL(url, "http://x").searchParams.get("externalReference");
        return send(200, { data: [...gateway.subs.values()].filter((s) => s.ref === ref && !s.deleted).map((s) => ({ id: s.id, deleted: false, externalReference: s.ref })) });
      }
      const pay = /^\/payments\/([^/]+)(\/bankSlip)?(\/refund)?$/.exec(url);
      if (pay && req.method === "GET") return send(200, { id: pay[1], status: gateway.payments.get(pay[1]) ?? "RECEIVED", refunds: null });
      if (pay && req.method === "POST" && pay[3]) {
        gateway.refunds.push({ path: url, body });
        if (gateway.refundAnswer === "lost") return void req.socket.destroy();
        if (gateway.refundAnswer === "no_balance") return send(400, { errors: [{ description: "Saldo insuficiente para o estorno" }] });
        return send(200, pay[2] ? { requestUrl: "https://www.asaas.com/estorno/abc" } : { id: pay[1], status: "RECEIVED", refunds: [{ status: "PENDING", value: body.value }] });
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
const subOf = (orgId: string) => must(admin().from("subscriptions").select("cancel_at_period_end, current_period_end").eq("org_id", orgId).in("status", ["active", "past_due"]).single<{ cancel_at_period_end: boolean; current_period_end: string | null }>());
/** Assinatura do plano A já criada no gateway, ainda sem pagamento. */
async function subscribe(orgId: string, tag: string): Promise<string> {
  const id = `sub_${run}_${tag}`;
  gateway.subs.set(id, { id, value: 19.9, deleted: false });
  const plan = await must(admin().from("subscription_plans").select("id").eq("code", plans[0].code).single<{ id: string }>());
  await must(admin().from("gateway_checkouts").insert({ gateway_subscription_id: id, gateway_customer_id: "cus", org_id: orgId, plan_id: plan.id, billing_cycle: "monthly", amount_cents: 1990 }).select("org_id"));
  return id;
}
let ev = 0;
const event = (name: string, sub: string, payment: string, over: Record<string, unknown> = {}) => ({
  id: `evt_${run}_${++ev}`, event: name, dateCreated: `2026-01-01 10:${String(Math.floor(ev / 60)).padStart(2, "0")}:${String(ev % 60).padStart(2, "0")}`,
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
  await page.getByText("Voltar ao Gratuito", { exact: true }).click();
  await expect(page.getByText(/continua até .*o fim do período já pago/)).toBeVisible();
  await page.getByRole("button", { name: "Confirmar e voltar ao Gratuito" }).click();
  await expect(page.getByText("O Asaas não confirmou o cancelamento")).toBeVisible();
  expect((await subOf(u.orgId)).cancel_at_period_end).toBe(false);
  gateway.failDelete = false;
  await page.getByRole("button", { name: "Confirmar e voltar ao Gratuito" }).click();
  await expect(page.getByText(/^Cancelada, vale até \d{2}\/\d{2}\/\d{4}$/)).toBeVisible();
  expect(gateway.subs.get(second)?.deleted).toBe(true);
  expect(await planOf(u.orgId)).toBe(plans[1].code);

  // Mesmo plano de novo: a cobrança começa quando o período pago acaba.
  const end = (await subOf(u.orgId)).current_period_end!;
  const again = await (async () => {
    await page.goto("/app/assinatura");
    await page.getByText("Contratar de novo", { exact: true }).click();
    const card = page.locator("details[open]");
    await expect(card.getByText("Você não perde nenhum dia")).toBeVisible();
    await card.getByLabel("CPF ou CNPJ do titular").fill("529.982.247-25");
    await card.getByRole("button", { name: "Ir para pagamento" }).click();
    await expect(page).toHaveURL(/\/termos\?fatura=/);
    return new URL(page.url()).searchParams.get("fatura")!;
  })();
  expect(gateway.subs.get(again)?.due).toBe(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(end)));
  // Outro plano: avisa que os dias restantes se perdem e só segue com a confirmação.
  await page.goto("/app/assinatura");
  await page.getByText(`Contratar ${plans[0].name}`).click();
  const other = page.locator("details[open]");
  await other.getByLabel("CPF ou CNPJ do titular").fill("529.982.247-25");
  await other.locator("form").evaluate((f: HTMLFormElement) => { f.noValidate = true; });
  await other.getByRole("button", { name: "Ir para pagamento" }).click();
  await expect(other.getByText("Marque a confirmação para continuar")).toBeVisible();
  await other.getByRole("checkbox").check();
  await other.getByRole("button", { name: "Ir para pagamento" }).click();
  await expect(page).toHaveURL(/\/termos\?fatura=/);
  expect(gateway.subs.get(again)?.deleted).toBe(true);
  expect(gateway.subs.get(new URL(page.url()).searchParams.get("fatura")!)?.due).toBe(day());

  // O período acaba: Gratuito, com explicação, e a tarefa diária acerta o registro.
  await must(admin().from("subscriptions").update({ current_period_end: new Date(Date.now() - 1000).toISOString() }).eq("org_id", u.orgId).eq("status", "active").select("id"));
  await page.goto("/app/assinatura");
  await expect(page.getByText("O período pago do plano cancelado terminou")).toBeVisible();
  expect(await planOf(u.orgId)).toBe("free");
  await must(admin().rpc("finish_canceled_subscriptions", { p_org: u.orgId }));
  expect((await subOf(u.orgId)).cancel_at_period_end).toBe(false);
  await context.close();
});

test("em atraso, voltar ao Gratuito vale na hora", async ({ browser, request }) => {
  const u = await createUser("atraso");
  const id = await subscribe(u.orgId, "atr");
  await hook(request, event("PAYMENT_RECEIVED", id, `pay_${run}_atr`, { dueDate: day(-35) }));
  await hook(request, event("PAYMENT_OVERDUE", id, `pay_${run}_atr2`, { status: "OVERDUE", dueDate: day(-2) }));
  const { page, context } = await login(browser, u);
  await page.goto("/app/assinatura");
  await page.getByText("Voltar ao Gratuito", { exact: true }).click();
  await expect(page.getByText("termina na hora, porque há pagamento em atraso")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar e voltar ao Gratuito" }).click();
  await expect.poll(() => planOf(u.orgId)).toBe("free");
  expect(gateway.subs.get(id)?.deleted).toBe(true);
  await context.close();
});

test("devolver: só o financeiro, com confirmação, uma vez, e concluído só com o aviso do Asaas", async ({ browser, request }) => {
  const [u, boss, adm] = await Promise.all([createUser("devolve", { name: "Cliente da Devolução" }), createUser("fin-dev", { staff: "finance" }), createUser("adm-dev", { staff: "admin" })]);
  const id = await subscribe(u.orgId, "dev");
  await must(admin().from("gateway_checkouts").update({ state: "canceled" }).eq("gateway_subscription_id", id).select("org_id"));
  const pix = `pay_${run}_pix`, slip = `pay_${run}_slip`, lost = `pay_${run}_lost`;
  await hook(request, event("PAYMENT_RECEIVED", id, pix));
  await hook(request, event("PAYMENT_RECEIVED", id, slip, { billingType: "BOLETO" }));
  await hook(request, event("PAYMENT_CONFIRMED", id, lost, { billingType: "CREDIT_CARD", status: "CONFIRMED" }));

  const a = await login(browser, adm);
  await a.page.goto("/admin/assinaturas");
  await expect(a.page.getByRole("listitem").filter({ hasText: pix })).toContainText("Só o financeiro");
  await expect(a.page.getByText("Devolver", { exact: true })).toHaveCount(0);
  await a.context.close();

  const { page, context } = await login(browser, boss, { viewport: { width: 390, height: 844 } });
  await page.goto("/admin");
  await page.getByRole("link", { name: "Ver devoluções" }).click();
  const row = (p: string) => page.locator("#devolver > ul > li").filter({ hasText: p });
  const send = async (p: string, button: string) => {
    const li = row(p);
    if (!(await li.locator("details[open]").count())) await li.locator("summary").click();
    await li.getByLabel("Motivo").fill("Pagou depois de cancelar");
    await expect(li.getByText(/Confirmo devolver R\$\s19,90 para a conta/)).toBeVisible();
    await li.getByRole("checkbox").check();
    await li.getByRole("button", { name: button }).dblclick();
  };
  // Sem saldo: nada muda e pode tentar de novo.
  gateway.refundAnswer = "no_balance";
  await send(pix, "Devolver R$");
  await expect(row(pix)).toContainText("Saldo insuficiente para o estorno");
  expect(gateway.refunds).toHaveLength(1);
  gateway.refundAnswer = "ok";
  await page.reload();
  await send(pix, "Devolver R$");
  await expect(row(pix)).toContainText("à espera da confirmação");
  expect(gateway.refunds.map((r) => r.path)).toEqual([`/payments/${pix}/refund`, `/payments/${pix}/refund`]);
  expect(gateway.refunds[1].body).toMatchObject({ value: 19.9 });
  await hook(request, event("PAYMENT_REFUNDED", id, pix, { status: "REFUNDED" }));
  await page.reload();
  await expect(row(pix)).toContainText("Devolvido, com confirmação do Asaas");

  // Boleto: link para quem pagou, sem dizer que devolveu.
  await send(slip, "Abrir pedido de devolução");
  await expect(row(slip).getByRole("link")).toHaveAttribute("href", "https://www.asaas.com/estorno/abc");
  await expect(row(slip)).toContainText("À espera de quem pagou");

  // Sem resposta: trava novo pedido e a conferência descobre o que aconteceu.
  gateway.refundAnswer = "lost";
  await send(lost, "Devolver R$");
  await expect(row(lost)).toContainText("Sem resposta do Asaas");
  await expect(row(lost).locator("summary")).toHaveCount(0);
  gateway.payments.set(lost, "REFUNDED");
  await row(lost).getByRole("button", { name: "Conferir no Asaas" }).click();
  await expect(row(lost)).toContainText("Devolvido, com confirmação do Asaas");
  expect(gateway.refunds).toHaveLength(4);
  await expectNoOverflow(page, "/admin/assinaturas com devoluções");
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

test("sem resposta do Asaas não sobra assinatura órfã nem cobrança dobrada", async ({ browser, request }) => {
  const u = await createUser("sem-resposta");
  const { page, context } = await login(browser, u);
  const submit = async () => {
    await page.goto("/app/assinatura");
    await page.getByText(`Contratar ${plans[0].name}`).click();
    const card = page.locator("details[open]");
    await card.getByLabel("CPF ou CNPJ do titular").fill("529.982.247-25");
    await card.getByRole("button", { name: "Ir para pagamento" }).click();
  };
  const mine = async () => {
    const rows = await must(admin().from("gateway_checkout_intents").select("id, state").eq("org_id", u.orgId).order("created_at")) as { id: string; state: string }[];
    return { states: rows.map((r) => r.state), alive: [...gateway.subs.values()].filter((s) => !s.deleted && rows.some((r) => r.id === s.ref)) };
  };
  // A resposta se perde e a busca também falha: a pessoa vê o erro e a intenção fica aberta.
  gateway.loseAnswer = gateway.failList = true;
  await submit();
  await expect(page.getByText("Não foi possível iniciar o pagamento agora")).toBeVisible();
  expect((await mine()).states).toEqual(["open"]);
  expect((await mine()).alive).toHaveLength(1);
  // Nova tentativa: a órfã é achada e cancelada, e a nova é achada pela referência mesmo sem resposta.
  gateway.failList = false;
  await submit();
  await expect(page).toHaveURL(/\/termos\?fatura=/);
  gateway.loseAnswer = false;
  const after = await mine();
  expect(after.states).toEqual(["linked", "linked"]);
  expect(after.alive.map((s) => s.id)).toEqual([new URL(page.url()).searchParams.get("fatura")]);
  expect(await (await hook(request, event("PAYMENT_RECEIVED", after.alive[0].id, `pay_${run}_sr`))).json()).toMatchObject({ result: "paid" });
  expect(await planOf(u.orgId)).toBe(plans[0].code);
  // Cobrança vencida apagada no Asaas tira o aviso de atraso.
  await hook(request, event("PAYMENT_OVERDUE", after.alive[0].id, `pay_${run}_sr2`, { status: "OVERDUE", dueDate: day(-1) }));
  await page.goto("/app/assinatura");
  await expect(page.getByText("Há um pagamento em atraso")).toBeVisible();
  expect(await (await hook(request, event("PAYMENT_DELETED", after.alive[0].id, `pay_${run}_sr2`, { status: "OVERDUE", dueDate: day(-1) }))).json()).toMatchObject({ result: "settled" });
  await page.reload();
  await expect(page.getByText("Há um pagamento em atraso")).toHaveCount(0);
  await context.close();
});

test("pagamento sem conta avisa a equipe até alguém conferir", async ({ browser, request }) => {
  const boss = await createUser("confere", { staff: "finance" });
  const payment = `pay_${run}_orfao`;
  expect(await (await hook(request, event("PAYMENT_RECEIVED", `sub_${run}_orfa`, payment))).json()).toMatchObject({ result: "unknown_subscription" });
  const { page, context } = await login(browser, boss);
  await page.goto("/admin");
  await expect(page.getByText(/de conferência/)).toBeVisible();
  await page.getByRole("link", { name: "Ver em Assinaturas" }).click();
  const row = page.getByRole("listitem").filter({ hasText: payment });
  await expect(row).toContainText("sem conta correspondente");
  await row.getByRole("button", { name: "Já conferi" }).click();
  await expect(row).toHaveCount(0);
  // As falhas provocadas neste arquivo também saem da lista.
  await admin().from("payment_webhook_events").update({ resolved_at: new Date().toISOString() }).like("event_id", `evt_${run}_%`).not("error", "is", null);
  await context.close();
});
