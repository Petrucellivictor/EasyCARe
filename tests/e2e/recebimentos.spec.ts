import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { clientFor, login, must, uniquePlate } from "./support/db";
import { expectNoOverflow, hydrated, watchErrors } from "./support/page";
import { createWorkshop } from "./support/workshop";

test("oficina registra pagamento em partes, anula com motivo e vê o que falta receber", async ({ browser }) => {
  test.setTimeout(120_000);
  const ws = await createWorkshop("caixa");
  const api = await clientFor(ws.owner);
  const car = await must(api.rpc("register_walk_in", { p_ws: ws.id, p_customer: null, p_name: "Maria Souza", p_phone: "(11) 91234-5678", p_email: null, p_vehicle: { vehicle_type: "car", make_name: "Fiat", model_name: "Uno", plate: uniquePlate(), current_km: "50000" } }));
  const so = (await must(api.rpc("open_service_order", { p_ws: ws.id, p_vehicle: car, p_appointment: null, p_entry_km: 50100, p_requested: "Freio" }))) as string;
  const [item] = await must(api.from("service_order_items").insert({ service_order_id: so, kind: "labor", description: "Troca de pastilhas", unit_price_cents: 30000 }).select("id").returns<{ id: string }[]>());

  const { page: p } = await login(browser, ws.owner, { viewport: { width: 390, height: 844 } });
  const errors = watchErrors(p);
  await p.goto(`/app/oficina/os/${so}`);
  const card = p.locator("#pagamento");
  await expect(card.getByText(/depois que ele aprovar/)).toBeVisible();
  await expect(card.getByText("Registrar pagamento")).toHaveCount(0);

  const fp = await must(api.rpc("quote_fingerprint", { p_so: so }));
  await api.rpc("record_quote_answer", { p_so: so, p_approved: [item.id], p_decision: "approved_all", p_fingerprint: fp, p_note: "Aprovou por telefone" }).throwOnError();
  for (const status of ["diagnosing", "in_service", "completed"]) await must(api.from("service_orders").update({ status }).eq("id", so).select("id"));

  await p.goto("/app/oficina/recebimentos");
  await expect(p.getByRole("link", { name: /OS #1, Maria Souza/ })).toBeVisible();
  await expect(p.getByText("R$ 300,00").first()).toBeVisible();
  await expectNoOverflow(p);
  await p.getByRole("link", { name: /OS #1, Maria Souza/ }).click();
  await expect(card).toBeVisible();
  await hydrated(p);

  // Acima do saldo: o erro aparece no campo e nada é gravado.
  await card.getByText("Registrar pagamento", { exact: true }).click();
  await expect(card.locator("#payment-amount")).toHaveValue("300,00");
  await card.locator("#payment-amount").fill("400");
  await card.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(card.getByText(/passa do que falta receber/)).toBeVisible();
  await card.locator("#payment-amount").fill("100");
  await card.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(card.getByText("Falta receber R$ 200,00")).toBeVisible();
  // O campo já vem com o saldo novo, e o segundo pagamento entra sem recarregar a página.
  await expect(card.locator("#payment-amount")).toHaveValue("200,00");
  await card.locator("#payment-method").selectOption("cash");
  await card.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(card.getByText("Tudo recebido")).toBeVisible();
  await expectNoOverflow(p);

  await card.getByRole("listitem").filter({ hasText: "Dinheiro" }).getByText("Anular", { exact: false }).first().click();
  await card.getByLabel("Motivo").last().selectOption("wrong_method");
  await card.getByRole("button", { name: "Anular registro" }).last().click();
  await expect(card.getByText("Anulado: forma ou data errada")).toBeVisible();
  await expect(card.getByText("Falta receber R$ 200,00")).toBeVisible();

  // Devolver sai do recebido, mas a OS não volta a dever.
  await card.getByText("Registrar devolução", { exact: true }).first().click();
  await card.locator("#refund-amount").fill("30");
  await card.getByRole("button", { name: "Registrar devolução" }).click();
  await expect(card.getByText(/Devolvido ao cliente, Pix/)).toBeVisible();
  await expect(card.getByText("Falta receber R$ 200,00")).toBeVisible();

  // O cliente, pelo link, vê o pago e o devolvido; o anulado não.
  const token = randomBytes(32).toString("base64url");
  await must(api.rpc("create_order_link", { p_so: so, p_token_hash: createHash("sha256").update(token).digest("hex") }));
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(`/os/${token}`);
  await expect(guest.getByText("Falta pagar R$ 200,00")).toBeVisible();
  await expect(guest.getByLabel("Pagamentos registrados").getByRole("listitem")).toHaveCount(2);
  await expect(guest.getByText(/Devolvido a você, Pix/)).toBeVisible();
  await expect(guest.getByLabel("Pagamentos registrados").getByText(/Dinheiro/)).toHaveCount(0);
  await expectNoOverflow(guest);
  await guest.context().close();

  await p.goto("/app/oficina/recebimentos?aba=recebidos");
  await expect(p.getByText("Recebido no mês").locator("..")).toContainText("R$ 70,00");
  await expect(p.getByText(/Anulado: forma ou data errada/)).toBeVisible();
  await expectNoOverflow(p);
  expect(errors).toEqual([]);
});
