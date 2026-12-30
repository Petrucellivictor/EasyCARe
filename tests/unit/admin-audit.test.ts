import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_AUDIT_ENTITIES, describeAdminAudit } from "@/lib/admin-audit";

describe("auditoria do admin em português", () => {
  it("não mostra nome de tabela nem código", () => {
    expect(describeAdminAudit({ action: "update", entity_type: "subscription_plans" })).toBe("Alteração em Planos e preços");
    expect(describeAdminAudit({ action: "user.access_blocked", entity_type: "auth.users" })).toBe("Bloqueio de acesso");
    expect(describeAdminAudit({ action: "x.y", entity_type: "tabela_nova" })).toBe("Outra ação em outros registros");
  });
  it("toda tabela com gatilho de auditoria tem nome", () => {
    const sql = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
    const tables = [...sql.matchAll(/create trigger \w*audit\w*\s+after[^;]*? on public\.(\w+)/gi)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThan(5);
    expect(tables.filter((t) => !ADMIN_AUDIT_ENTITIES[t])).toEqual([]);
  });
});
