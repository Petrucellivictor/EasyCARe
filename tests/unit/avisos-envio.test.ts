import { beforeEach, describe, expect, it, vi } from "vitest";

// Banco falso: devolve o que a inserção do aviso responder em cada teste.
const m = vi.hoisted(() => ({ insert: { data: null as { id: string } | null, error: null as { code: string; message: string } | null }, mails: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/notifications/channels", () => ({ sendEmail: async () => { m.mails++; return { status: "sent" }; }, sendPush: async () => ({ status: "sent" }) }));

import type { SupabaseClient } from "@supabase/supabase-js";
import { alreadySent } from "@/lib/notifications/dedupe";
import { runDeadlinesJob } from "@/lib/notifications/dispatch";
import { resolveBaseline } from "@/lib/maintenance/engine";

const rows: Record<string, unknown[]> = {
  vehicle_deadlines: [{ id: "d", org_id: "o", vehicle_id: "v", title: "IPVA", due_on: "2027-01-05", vehicles: { make_name: "Fiat", model_name: "Uno", model_year: 2020, archived_at: null } }],
  organization_members: [{ user_id: "u" }],
};
const admin = {
  from: (table: string) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null, count: rows[table]?.length ?? 0 }).then(ok) };
    for (const f of ["select", "eq", "in", "is", "lte", "order", "range", "returns", "upsert"]) q[f] = () => q;
    q.maybeSingle = async () => ({ data: null, error: null });
    q.insert = () => ({ select: () => ({ maybeSingle: async () => m.insert }) });
    return q;
  },
  auth: { admin: { getUserById: async () => ({ data: { user: { email: "a@x.com" } }, error: null }) } },
} as unknown as SupabaseClient;
const dup = (name: string) => ({ code: "23505", message: `duplicate key value violates unique constraint "${name}"` });
const run = () => runDeadlinesJob(admin, "2026-12-31");

describe("aviso gravado e enviado", () => {
  beforeEach(() => { m.mails = 0; m.insert = { data: null, error: null }; });
  it("novo: envia uma vez", async () => {
    m.insert.data = { id: "n" };
    expect(await run()).toMatchObject({ notifications: 1, emails: 1, errors: [] });
  });
  it("já enviado: não envia nem falha", async () => {
    m.insert.error = dup("uq_notifications_dedupe");
    expect(await run()).toMatchObject({ notifications: 0, errors: [] });
    expect(m.mails).toBe(0);
  });
  it("disputa pelo não lido não é \"já enviado\": vira erro e a próxima execução tenta de novo", async () => {
    m.insert.error = dup("uq_notifications_unread_item");
    expect((await run()).errors).toHaveLength(1);
    expect(alreadySent(m.insert.error)).toBe(false);
  });
  it("ciclo que já passou (sem linha): não envia nem falha", async () => {
    expect(await run()).toMatchObject({ notifications: 0, errors: [] });
    expect(m.mails).toBe(0);
  });
});

it("registro repetido (mesma data e km) não troca a última realização", () => {
  const r = (id: string) => ({ id, performedAt: "2026-01-01", km: 1000, voided: false, catalogIds: ["c"] });
  expect(resolveBaseline([r("primeiro"), r("segundo")], "c")?.recordId).toBe("primeiro");
});
