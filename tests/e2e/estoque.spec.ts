import { expect, test } from "@playwright/test";
import { clientFor, login, must, uniquePlate } from "./support/db";
import { expectNoOverflow, hydrated, watchErrors } from "./support/page";
import { createWorkshop } from "./support/workshop";

test("oficina cadastra peça, conta a prateleira, usa na OS e a entrega baixa o estoque", async ({ browser }) => {
  test.setTimeout(120_000);
  const ws = await createWorkshop("estoque");
  const api = await clientFor(ws.owner);
  const car = await must(api.rpc("register_walk_in", { p_ws: ws.id, p_customer: null, p_name: "Maria Souza", p_phone: "(11) 91234-5678", p_email: null, p_vehicle: { vehicle_type: "car", make_name: "Fiat", model_name: "Uno", plate: uniquePlate(), current_km: "50000" } }));
  const so = (await must(api.rpc("open_service_order", { p_ws: ws.id, p_vehicle: car, p_appointment: null, p_entry_km: 50100, p_requested: "Revisão" }))) as string;
  const { page: p } = await login(browser, ws.owner, { viewport: { width: 390, height: 844 } });
  const errors = watchErrors(p);

  // Só o nome basta, com o mínimo zero que já vem no campo.
  await p.goto("/app/oficina/pecas");
  await hydrated(p);
  await p.locator("#name").fill("Vela");
  await p.getByRole("button", { name: "Cadastrar peça" }).click();
  await expect(p.getByText(/Informe agora quantas há/)).toBeVisible();
  await p.goto("/app/oficina/pecas");
  await expect(p.getByRole("link", { name: /Vela/ })).toBeVisible();
  await hydrated(p);
  await p.locator("#name").fill("Filtro de óleo");
  await p.locator("#brand").fill("Marca A");
  await p.locator("#price").fill("abc");
  await p.locator("#min_quantity").fill("2");
  await p.getByRole("button", { name: "Cadastrar peça" }).click();
  await expect(p.locator("#price")).toHaveAttribute("aria-invalid", "true");
  await p.locator("#price").fill("45,90");
  await p.getByRole("button", { name: "Cadastrar peça" }).click();
  await expect(p.getByText(/Informe agora quantas há/)).toBeVisible();
  await expectNoOverflow(p);

  await hydrated(p);
  await p.locator("#kind").selectOption("count");
  await p.locator("#move_quantity").fill("3");
  await p.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(p.getByText("Estoque atualizado: 3.")).toBeVisible();
  // Segundo registro sem recarregar: a chave do formulário precisa ser nova.
  await p.locator("#kind").selectOption("out");
  await p.locator("#move_quantity").fill("9");
  await p.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(p.getByText(/A saída passa do que há na prateleira/)).toBeVisible();
  await p.locator("#move_quantity").fill("1");
  await p.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(p.getByText("Estoque atualizado: 2.")).toBeVisible();
  await expect(p.getByText("−1", { exact: true })).toBeVisible();

  await p.goto(`/app/oficina/os/${so}`);
  await hydrated(p);
  await p.getByText("Adicionar peça do estoque", { exact: true }).click();
  await p.locator("#stock_part").fill("Filtro");
  await p.getByRole("button", { name: "Adicionar ao orçamento" }).click();
  await expect(p.locator("#stock_part")).toHaveAttribute("aria-invalid", "true");
  await p.locator("#stock_part").fill("Filtro de óleo, Marca A");
  await expect(p.locator("#stock_price")).toHaveValue("45,90");
  await expect(p.getByText("2 em estoque")).toBeVisible();
  await p.getByRole("button", { name: "Adicionar ao orçamento" }).click();
  await expect(p.getByText(/Peça adicionada/)).toBeVisible();
  await expect(p.locator("#stock_part")).toHaveValue("");
  await expectNoOverflow(p);

  const [item] = await must(api.from("service_order_items").select("id").eq("service_order_id", so).returns<{ id: string }[]>());
  const fp = await must(api.rpc("quote_fingerprint", { p_so: so }));
  await api.rpc("record_quote_answer", { p_so: so, p_approved: [item.id], p_decision: "approved_all", p_fingerprint: fp, p_note: "Aprovou por telefone" }).throwOnError();
  await p.goto("/app/oficina/pecas?aba=repor");
  await expect(p.getByRole("link", { name: /Filtro de óleo.*1\s*repor/ })).toBeVisible();

  // A separada já está no carro: a contagem pergunta por ela e a entrega não baixa duas vezes.
  await p.getByRole("link", { name: /Filtro de óleo/ }).click();
  await hydrated(p);
  await p.locator("#kind").selectOption("count");
  await p.locator("#move_quantity").fill("1");
  await p.locator("#installed").fill("2");
  await p.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(p.getByText(/Passa do total de peças separadas/)).toBeVisible();
  await p.locator("#installed").fill("1");
  await p.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(p.getByText("Estoque atualizado: 2.")).toBeVisible();

  for (const status of ["diagnosing", "in_service", "completed"]) await must(api.from("service_orders").update({ status }).eq("id", so).select("id"));
  await must(api.rpc("deliver_service_order", { p_so: so, p_exit_km: 50110, p_catalog_ids: [], p_confirm_unlinked: ["Filtro de óleo"] }));
  await p.reload();
  await expect(p.getByRole("link", { name: "Usada na OS #1" })).toBeVisible();
  await expect(p.getByText("No total", { exact: true }).locator("..")).toContainText("1");
  await expectNoOverflow(p);
  expect(errors).toEqual([]);
});
