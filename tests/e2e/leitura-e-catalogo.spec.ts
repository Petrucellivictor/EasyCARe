import { expect, test } from "@playwright/test";
import { addMember, admin, clientFor, createUser, createVehicle, day, login, must } from "./support/db";
import { required } from "./support/env";
import { expectNoOverflow, openOk } from "./support/page";
import { createWorkshop } from "./support/workshop";

const ROLE = /Seu papel nesta conta é Leitura/;

test("papel Leitura só consulta, na tela e no banco", async ({ browser }) => {
  const [ws, boss, reader] = await Promise.all([createWorkshop("r7-oficina"), createUser("r7-dono", { plan: "fleet" }), createUser("r7-leitura")]);
  await addMember(boss.orgId, reader, "viewer");
  const vehicle = await createVehicle(boss, { model_name: "Consulta" });
  const api = await clientFor(boss), ro = await clientFor(reader);
  const start = new Date(Date.now() + 3 * 86_400_000); start.setUTCMinutes(0, 0, 0);
  const appt = await must(api.from("appointments").insert({ vehicle_id: vehicle, org_id: boss.orgId, workshop_id: ws.id, requested_by: boss.id, requested_start: start.toISOString() }).select("id").single<{ id: string }>());
  const chat = (await must(api.rpc("open_conversation", { p_so: null, p_appointment: appt.id }))) as string;
  await must(api.from("chat_messages").insert({ conversation_id: chat, sender_id: boss.id, sender_side: "customer", kind: "text", body: "Chego às nove" }).select("id"));

  const { page, context } = await login(browser, reader, { viewport: { width: 390, height: 844 } });
  await context.addCookies([{ name: "ec_org", value: boss.orgId, url: required("NEXT_PUBLIC_APP_URL") }]);
  await openOk(page, "/app/agendamentos");
  await expect(page.getByText(ROLE)).toHaveCount(1);
  await expect(page.locator("main").getByText(ws.name).first()).toBeVisible();
  await expect(page.locator("main").getByRole("button", { name: /Conversar|Cancelar|Aceitar|Revogar/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Agendar em uma oficina" })).toHaveCount(0);
  await expectNoOverflow(page);
  await openOk(page, `/app/chat/${chat}`);
  await expect(page.getByText("Chego às nove").last()).toBeVisible();
  await expect(page.getByText(ROLE)).toBeVisible();
  await expect(page.getByLabel("Mensagem", { exact: true })).toHaveCount(0);
  await openOk(page, `/app/veiculos/${vehicle}`);
  await expect(page.getByText(ROLE)).toBeVisible();
  await expect(page.getByRole("button", { name: /Novo registro|Atualizar km/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Registrar|Atualizar km|Editar|Configurar plano/ })).toHaveCount(0);

  expect((await ro.from("appointments").update({ status: "canceled" }).eq("id", appt.id)).error?.message).toContain("READ_ONLY_ROLE");
  expect((await ro.from("chat_messages").insert({ conversation_id: chat, sender_id: reader.id, sender_side: "customer", kind: "text", body: "oi" })).error?.message).toContain("READ_ONLY_ROLE");
  expect((await ro.storage.from("workshop-files").upload(`chat/${chat}/a.png`, new Blob(["x"], { type: "image/png" }))).error).not.toBeNull();
  await context.close();
});

test("moto não lista o que não existe nela, e o que ela já usa continua", async ({ browser }) => {
  const [u, ws] = await Promise.all([createUser("r7-moto", { plan: "family" }), createWorkshop("r7-agenda")]);
  const bike = await createVehicle(u, { vehicle_type: "motorcycle", model_name: "Moto" });
  const car = await createVehicle(u, { model_name: "Carro" });
  const items = await must(admin().from("maintenance_catalog").select("id, code").in("code", ["air_conditioning", "cabin_filter"])) as { id: string; code: string }[];
  const id = (code: string) => items.find((i) => i.code === code)!.id;
  // Como nas motos cadastradas antes: previsão vazia gravada para os dois. O filtro de cabine tem registro.
  await must(admin().from("maintenance_schedules").upsert(items.map((i) => ({ vehicle_id: bike, catalog_id: i.id, status: "not_configured" })), { onConflict: "vehicle_id,catalog_id" }).select("id"));
  await must((await clientFor(u)).rpc("record_maintenance", { p_vehicle: bike, p_title: "Filtro", p_performed_at: day(-1), p_km: 45000, p_performer: "self", p_catalog_ids: [id("cabin_filter")] }));

  const { page, context } = await login(browser, u);
  for (const path of [`/app/veiculos/${bike}?aba=manutencoes`, `/app/veiculos/${bike}/registrar`]) {
    await openOk(page, path);
    await expect(page.locator("main").getByText("Filtro de cabine").first()).toBeAttached();
    await expect(page.locator("main").getByText("Ar-condicionado (manutenção)")).toHaveCount(0);
  }
  await openOk(page, `/app/veiculos/${car}/registrar`);
  await expect(page.locator("main").getByText("Ar-condicionado (manutenção)").first()).toBeAttached();

  await openOk(page, `/app/oficinas/${ws.id}`);
  const ac = page.locator("#agendar").getByText("Ar-condicionado (manutenção)");
  await page.locator("#vehicle_id").selectOption(bike);
  await expect(ac).toHaveCount(0);
  await page.locator("#vehicle_id").selectOption(car);
  await expect(ac).toHaveCount(1);
  expect(await must(admin().from("maintenance_schedules").select("id").eq("vehicle_id", bike).in("catalog_id", items.map((i) => i.id)))).toHaveLength(2);
  await context.close();
});
