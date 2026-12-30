import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { admin, createUser, createVehicle, day, login, must } from "./support/db";
import { required } from "./support/env";

/** Servidor HTTP que responde no lugar da API do Claude, só durante este teste (ANTHROPIC_BASE_URL em support/env.ts). */
const api = { fail: false, requests: [] as string[] };
let server: Server;
const answer = {
  summary: "O relato combina com pastilhas gastas.", urgency: "today", urgency_reason: "Freio não espera.",
  causes: [{ name: "Pastilhas gastas", likelihood: "high", why: "O chiado aparece ao frear." }],
  safe_checks: ["Olhe o nível do fluido com o motor frio."], workshop_questions: ["As pastilhas estão no limite?"], missing_info: [],
};

test.beforeAll(async () => {
  server = createServer((req, res) => {
    void (async () => {
      let raw = "";
      for await (const c of req) raw += String(c);
      const send = (status: number, body: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body)); };
      if (req.headers.authorization !== `Bearer ${required("ANTHROPIC_API_KEY")}`) return send(401, { type: "error", error: { type: "authentication_error", message: "chave" } });
      if (!req.url?.startsWith("/v1/messages")) return send(404, { type: "error", error: { type: "not_found_error", message: "rota" } });
      api.requests.push(raw);
      if (api.fail) return send(400, { type: "error", error: { type: "invalid_request_error", message: "falha de teste" } });
      return send(200, { id: "msg_e2e", type: "message", role: "assistant", model: "claude-e2e", stop_reason: "end_turn", stop_sequence: null,
        content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 } });
    })();
  });
  await new Promise<void>((resolve) => { server.listen(Number(new URL(required("ANTHROPIC_BASE_URL")).port), "127.0.0.1", resolve); });
});
test.afterAll(async () => { await new Promise((resolve) => { server.close(resolve); }); });

test("assistente responde, não envia nomes e devolve a cota quando falha", async ({ browser }) => {
  const u = await createUser("assistente", { name: "Zuleide Quixaba" });
  const id = await createVehicle(u);
  const used = async () => (await must(admin().from("ai_usage_user_daily").select("used").eq("user_id", u.id).eq("day", day()).single<{ used: number }>())).used;
  const { page, context } = await login(browser, u);
  await page.goto(`/app/veiculos/${id}/assistente`);
  await page.getByLabel(/Autorizo o envio/).check();
  await page.getByRole("button", { name: "Autorizar e continuar" }).click();

  const symptom = page.getByLabel("O que está acontecendo?");
  await symptom.fill("Sou a zuleide, CPF 529 982 247 25. Chia quando piso para parar.");
  await page.getByRole("button", { name: "Pedir orientação" }).click();
  await expect(page.getByText("O relato combina com pastilhas gastas.").first()).toBeVisible();
  expect(await used()).toBe(1);
  expect(api.requests).toHaveLength(1);
  expect(api.requests[0]).toContain("Chia quando piso");
  for (const s of ["zuleide", "Quixaba", "247 25"]) expect(api.requests[0].toLowerCase()).not.toContain(s.toLowerCase());
  expect(await must(admin().from("ai_consultations").select("id").eq("vehicle_id", id))).toHaveLength(1);

  api.fail = true;
  await symptom.fill("Agora vibra o volante a 80 por hora.");
  await page.getByRole("button", { name: "Pedir orientação" }).click();
  await expect(page.getByText("O assistente está fora do ar agora")).toBeVisible();
  expect(api.requests).toHaveLength(2);
  expect(await used()).toBe(1);
  expect(await must(admin().from("ai_consultations").select("id").eq("vehicle_id", id))).toHaveLength(1);
  await context.close();
});
