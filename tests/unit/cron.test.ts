import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  clean: async () => ({ removed: 0 }),
  maintenance: vi.fn(), retry: vi.fn(async () => ({ emails: 0 })), after: vi.fn(), saved: [] as { op: string; row: unknown }[], logFails: false,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ integrations: { payments: false }, serverEnv: { cronSecret: "segredo" } }));
vi.mock("@/lib/notifications/dispatch", () => ({ runMaintenanceJob: m.maintenance, runDeadlinesJob: m.clean }));
vi.mock("@/lib/notifications/fleet-jobs", () => ({ runDriverLicensesJob: m.clean }));
vi.mock("@/lib/notifications/workshop-jobs", () => ({ runAppointmentRemindersJob: m.clean, runWarrantiesJob: m.clean }));
vi.mock("@/lib/notifications/email-retry", () => ({ runEmailRetriesJob: m.retry }));
vi.mock("@/lib/payments/billing", () => ({ cancelSuperseded: async () => ({ canceled: 0, pending: 0 }), reconcileIntents: m.clean }));
vi.mock("@/lib/payments/refunds", () => ({ checkOpenRefunds: m.clean }));
vi.mock("@/lib/listings-server", () => ({ purgeClosedVerifications: m.clean }));
vi.mock("@/lib/storage-cleanup", () => ({ removeOrphanFiles: m.clean }));
vi.mock("@/lib/uploads", () => ({ purgeUploadInbox: m.after }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({
  rpc: async () => ({ data: 0, error: null }),
  from: () => {
    const done = (op: string, row: unknown, data: unknown) => {
      if (m.logFails) throw new Error("banco fora");
      m.saved.push({ op, row });
      return Promise.resolve({ data, error: null });
    };
    return {
      insert: (row: unknown) => ({ select: () => ({ single: () => done("insert", row, { id: 7 }) }) }),
      update: (row: unknown) => ({ eq: () => done("update", row, null) }),
      delete: () => ({ lt: (_: string, day: string) => done("delete", day, null) }),
    };
  },
}) }));

import { NextRequest } from "next/server";
import { GET } from "@/app/api/cron/maintenance/route";
import { errorText, lastRunItem, taskSummary, type JobRun } from "@/lib/job-runs";

const call = (secret = "segredo") => GET(new NextRequest("http://localhost/api/cron/maintenance", { headers: { authorization: `Bearer ${secret}` } }));

describe("tarefa diária", () => {
  beforeEach(() => {
    m.saved.length = 0; m.logFails = false;
    m.maintenance.mockReset().mockResolvedValue({ vehicles: 3, errors: [] });
    m.after.mockReset().mockResolvedValue({ removed: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  it("sem o segredo não roda nem registra", async () => {
    expect((await call("errado")).status).toBe(401);
    expect(m.maintenance).not.toHaveBeenCalled();
    expect(m.saved).toEqual([]);
  });
  it("tudo certo: 200, registro com contagens e limpeza de 90 dias", async () => {
    expect((await call()).status).toBe(200);
    expect(m.saved.map((s) => s.op)).toEqual(["insert", "update", "delete"]);
    expect(m.saved[1].row).toMatchObject({ ok: true, tasks: { maintenance: { ok: true, errors: 0, counts: { vehicles: 3 } } } });
    expect((Date.now() - Date.parse(String(m.saved[2].row))) / 86_400_000).toBeCloseTo(90, 2);
  });
  it("falha parcial dá 500, segue até a última tarefa e não grava o texto do erro", async () => {
    m.maintenance.mockResolvedValue({ vehicles: 2, errors: ["veiculo-123: falhou"] });
    expect((await call()).status).toBe(500);
    expect(m.after).toHaveBeenCalledOnce();
    expect(m.saved[1].row).toMatchObject({ ok: false, tasks: { maintenance: { ok: false, errors: 1 }, upload_inbox: { ok: true } } });
    expect(JSON.stringify(m.saved)).not.toContain("veiculo-123");
  });
  it("tarefa que lança dá 500 e não impede as outras", async () => {
    m.maintenance.mockRejectedValue(new Error("caiu"));
    expect((await call()).status).toBe(500);
    expect(m.after).toHaveBeenCalledOnce();
  });
  it("novo envio de e-mails é a última tarefa e tem hora para parar", async () => {
    m.retry.mockClear();
    const before = Date.now();
    await call();
    expect(m.retry.mock.invocationCallOrder[0]).toBeGreaterThan(m.after.mock.invocationCallOrder[0]);
    const [, , until] = m.retry.mock.calls[0] as unknown as [unknown, string, number];
    expect(until - before).toBeGreaterThan(0);
    expect(until - before).toBeLessThan(270_000);
  });
  it("falha ao registrar não interrompe nada", async () => {
    m.logFails = true;
    expect((await call()).status).toBe(200);
    expect(m.after).toHaveBeenCalledOnce();
  });
});

describe("última execução no Admin", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  const ago = (h: number) => new Date(now - h * 3_600_000).toISOString();
  const run = (h: number, ok: boolean, finished = true): JobRun => ({ started_at: ago(h), finished_at: finished ? ago(h) : null, ok, tasks: { maintenance: { ok, errors: ok ? 0 : 1, counts: {} } } });
  it("alerta sem execução, sem sucesso ou com sucesso há mais de 26 horas", () => {
    expect(lastRunItem(null, null, now).status).toBe("fail");
    expect(lastRunItem(run(1, false), null, now).status).toBe("fail");
    expect(lastRunItem(run(27, true), ago(27), now).status).toBe("fail");
    expect(lastRunItem(run(1, false), ago(27), now).status).toBe("fail");
    expect(lastRunItem(run(25, true), ago(25), now).status).toBe("ok");
  });
  it("falha recente com sucesso ainda dentro do prazo é atenção e diz o que falhou", () => {
    expect(lastRunItem(run(1, false), ago(25), now)).toMatchObject({ status: "warn", detail: expect.stringContaining("avisos de manutenção") });
    expect(lastRunItem(run(1, false, false), ago(25), now).detail).toContain("não terminou");
  });
  it("resumo guarda só números", () => {
    expect(taskSummary({ linked: ["sub_1"], open: 2, note: "x", errors: ["a", "b"] })).toEqual({ ok: false, errors: 2, counts: { linked: 1, open: 2 } });
    expect(errorText({ message: "do banco" })).toBe("do banco");
  });
});
