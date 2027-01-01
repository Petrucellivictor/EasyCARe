import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  email: true, results: [] as unknown[], sends: [] as { payload: { to: string; subject: string; text: string }; key?: string }[],
  queue: [] as Record<string, unknown>[], rpcs: [] as unknown[], updates: [] as Record<string, unknown>[], userError: null as { message: string } | null,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ integrations: { get email() { return m.email; }, push: false }, env: { appUrl: "https://app.local" }, serverEnv: { resendApiKey: "re_x", emailFrom: "a@b.c" } }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (payload: { to: string; subject: string; text: string }, o?: { idempotencyKey: string }) => {
  m.sends.push({ payload, key: o?.idempotencyKey });
  return m.results.shift() ?? { data: { id: "ok" }, error: null };
} }; } }));

import type { SupabaseClient } from "@supabase/supabase-js";
import { adminWorkshopFilter } from "@/lib/admin-workshop-search";
import { logsOnlyAssigned } from "@/lib/fleet/drivers";
import { deliver } from "@/lib/notifications/dispatch";
import { runEmailRetriesJob } from "@/lib/notifications/email-retry";
import { single } from "@/lib/search-params";
import { alertVehicleNames } from "@/lib/vehicle-name";

const admin = {
  rpc: (fn: string, args: unknown) => { m.rpcs.push([fn, args]); return { maybeSingle: async () => ({ data: m.queue.shift() ?? null, error: null }) }; },
  from: () => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) };
    q.eq = () => q;
    q.update = q.upsert = (row: Record<string, unknown>) => { m.updates.push(row); return q; };
    return q;
  },
  auth: { admin: { getUserById: async () => (m.userError ? { data: { user: null }, error: m.userError } : { data: { user: { email: "a@x.com" } }, error: null }) } },
} as unknown as SupabaseClient;
const down = { data: null, error: { name: "application_error", statusCode: null, message: "Unable to fetch data" } };
const refused = { data: null, error: { name: "validation_error", statusCode: 422, message: "Endereço inválido" } };

beforeEach(() => Object.assign(m, { email: true, results: [], sends: [], queue: [], rpcs: [], updates: [], userError: null }));

describe("nome do veículo no alerta", () => {
  const v = (id: string, o: object = {}) => ({ id, make_name: "Fiat", model_name: "Strada", model_year: 2022, plate: "ABC1D23", ...o });
  it("sem placa quando o modelo e o ano bastam", () => {
    const names = alertVehicleNames([v("a"), v("b", { model_year: 2024, plate: "XYZ1D23" }), v("c", { model_name: "Uno", plate: "QWE1D23" })]);
    expect([...names.values()]).toEqual(["Fiat Strada 2022", "Fiat Strada 2024", "Fiat Uno 2022"]);
  });
  it("com placa só nos que se confundem, mesmo com ano em branco ou grafia diferente", () => {
    const names = alertVehicleNames([v("a"), v("b", { make_name: "fiat ", model_year: null, plate: "XYZ1D23" }), v("c", { model_name: "Uno" })]);
    expect(names.get("a")).toBe("Fiat Strada · ABC1D23");
    expect(names.get("b")).toContain("XYZ1D23");
    expect(names.get("c")).toBe("Fiat Uno 2022");
  });
  it("iguais e sem placa levam código", () => {
    expect(new Set(alertVehicleNames([v("aaaa1", { plate: null }), v("bbbb1", { plate: null })]).values()).size).toBe(2);
  });
});

describe("primeiro envio", () => {
  const out = () => ({ emails: 0, pushes: 0, skipped: 0, errors: [] as string[] });
  const go = (o = out()) => deliver(admin, "n1", "u", undefined, { title: "T", body: "B" }, "/app", o).then(() => o);
  it("falha de rede: repete na hora com a mesma chave, para não duplicar", async () => {
    m.results = [down];
    expect(await go()).toMatchObject({ emails: 1, errors: [] });
    expect(m.sends.map((s) => s.key)).toEqual(["aviso-n1-1", "aviso-n1-1"]);
  });
  it("recusa clara: não insiste e fica como falha", async () => {
    m.results = [refused];
    expect((await go()).errors).toHaveLength(1);
    expect(m.sends).toHaveLength(1);
    expect(m.updates[0]).toMatchObject({ status: "failed", attempts: 1, last_attempt_at: expect.any(String) });
  });
  it("sem provedor, nem a falha ao ler o endereço entra na fila", async () => {
    m.email = false;
    await go();
    m.userError = { message: "caiu" };
    await go();
    expect(m.updates.map((u) => u.status)).toEqual(["skipped", "skipped"]);
    expect(m.sends).toEqual([]);
  });
});

describe("novo envio na tarefa seguinte", () => {
  const item = (o: object = {}) => ({ delivery_id: "d1", user_id: "u", attempt: 2, title: "IPVA vence hoje", body: "IPVA do Fiat Uno vence hoje.", link: "/app", noticed_at: "2026-12-30T12:00:00Z", ...o });
  const start = "2026-12-31T09:00:00.000Z";
  const later = () => Date.now() + 60_000;
  it("sem provedor não reserva nada", async () => {
    m.email = false; m.queue = [item()];
    expect(await runEmailRetriesJob(admin, start, later())).toEqual({ retried: 0, emails: 0, stopped: 0, errors: [] });
    expect(m.rpcs).toEqual([]);
  });
  it("envia até esvaziar e diz de quando é o aviso", async () => {
    m.queue = [item(), item({ delivery_id: "d2", attempt: 3 })];
    m.results = [{ data: { id: "r1" }, error: null }, refused];
    expect(await runEmailRetriesJob(admin, start, later())).toMatchObject({ retried: 2, emails: 1, errors: [expect.stringContaining("tentativa 3")] });
    expect(m.rpcs[0]).toEqual(["claim_email_retry", { p_before: start }]);
    expect(m.sends[0]).toMatchObject({ key: "aviso-d1-2", payload: { subject: "Aviso de 30/12/2026: IPVA vence hoje", text: expect.stringContaining("Este aviso é de 30/12/2026") } });
    expect(m.updates).toMatchObject([{ status: "sent", provider_message_id: "r1" }, { status: "failed", sent_at: null }]);
  });
  it("429: para na hora, devolve a tentativa e nem reserva os demais", async () => {
    m.queue = [item({ attempt: 3 }), item({ delivery_id: "d2" })];
    m.results = [{ data: null, error: { name: "daily_quota_exceeded", statusCode: 429, message: "limite" } }];
    expect(await runEmailRetriesJob(admin, start, later())).toMatchObject({ retried: 1, emails: 0, stopped: 1 });
    expect(m.updates).toMatchObject([{ status: "failed", attempts: 2 }]);
    expect(m.sends).toHaveLength(1);
    expect(m.queue).toHaveLength(1);
  });
  it("tempo esgotado: não reserva mais nada", async () => {
    m.queue = [item()];
    expect(await runEmailRetriesJob(admin, start, Date.now())).toEqual({ retried: 0, emails: 0, stopped: 1, errors: [] });
    expect(m.rpcs).toEqual([]);
  });
  it("provedor que não responde: para em 20 s e deixa reservado, porque o e-mail pode ter saído", async () => {
    vi.useFakeTimers();
    try {
      m.queue = [item(), item({ delivery_id: "d2" })];
      m.results = [new Promise(() => {})];
      const run = runEmailRetriesJob(admin, start, later());
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await run).toMatchObject({ retried: 1, stopped: 1, errors: [expect.any(String)] });
      expect(m.updates).toEqual([{ last_error: "O provedor não respondeu a tempo" }]);
      expect(m.queue).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
  it("endereço ilegível conta como falha e não para a fila", async () => {
    m.queue = [item(), item()]; m.userError = { message: "caiu" };
    expect(await runEmailRetriesJob(admin, start, later())).toMatchObject({ retried: 2, emails: 0 });
    expect(m.updates.map((u) => u.status)).toEqual(["failed", "failed"]);
  });
});

describe("busca de oficinas do administrador", () => {
  it("CNPJ inteiro ou em parte, com ou sem pontuação", () => {
    for (const q of ["12.345.678/0001-90", "12345678000190", " CNPJ 12.345.678/0001-90 "]) expect(adminWorkshopFilter(q)).toContain("cnpj.like.*12345678000190*");
    expect(adminWorkshopFilter("12.345")).toContain("cnpj.like.*12345*");
    expect(adminWorkshopFilter("Oficina 24")).not.toContain("cnpj");
  });
  it("nome sem acento e sem deixar passar sintaxe do filtro", () => {
    expect(adminWorkshopFilter("mecânica")).toBe(adminWorkshopFilter("MECANICA"));
    const f = adminWorkshopFilter('x",status.eq.approved,(a\\')!;
    expect(f.match(/"/g)).toHaveLength(4);
    expect(f).not.toContain("status.eq");
    expect(f).not.toContain("\\");
  });
  it("vazio ou só pontuação não filtra", () => {
    for (const q of [undefined, "", "  ", "-./", "%"]) expect(adminWorkshopFilter(q)).toBeNull();
  });
});

describe("parâmetro repetido no endereço", () => {
  it("vale o primeiro", () => {
    expect(single({ q: ["a", "b"], p: "2", x: undefined })).toEqual({ q: "a", p: "2", x: undefined });
  });
  it("toda página que lê searchParams passa por single ou trata a lista", () => {
    const pages = readdirSync("src/app", { recursive: true, encoding: "utf8" }).filter((f) => /page\.tsx$/.test(f)).map((f) => [f, readFileSync(`src/app/${f}`, "utf8")]);
    const reading = pages.filter(([, s]) => s.includes("searchParams"));
    expect(reading.length).toBeGreaterThan(30);
    expect(reading.filter(([, s]) => !s.includes("RawParams") && !/single\(await searchParams\)|searchParams\.then\(single\)/.test(s)).map(([f]) => f)).toEqual([]);
  });
});

it("regra do motorista só vale ligada e com o recurso no plano", () => {
  const plan = (drivers: boolean) => ({ features: { drivers } });
  expect(logsOnlyAssigned({ drivers_only_assigned: true }, plan(true))).toBe(true);
  expect(logsOnlyAssigned({ drivers_only_assigned: true }, plan(false))).toBe(false);
  expect(logsOnlyAssigned({ drivers_only_assigned: false }, plan(true))).toBe(false);
  expect(logsOnlyAssigned(null, plan(true))).toBe(false);
});
