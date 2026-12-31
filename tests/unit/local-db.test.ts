import { describe, expect, it } from "vitest";
import { localPsql } from "../e2e/support/local-db";

const bare = { NODE_ENV: "test" } as const;

describe("psql dos testes só no banco local", () => {
  it.each([undefined, "", "postgresql://postgres:x@localhost:54322/postgres", "postgres://postgres@127.0.0.1/postgres", "postgresql://postgres@[::1]:5432/postgres"])("aceita %s", (url) => {
    expect(["localhost", "127.0.0.1", "::1"]).toContain(localPsql(url, bare).args[2]);
  });
  it.each([
    "postgresql://postgres:x@db.projeto.supabase.co:5432/postgres", "postgresql://localhost@remoto.com/postgres", "postgresql://localhost.remoto.com/postgres", "postgresql://127.0.0.1,remoto.com/postgres",
    "postgresql://localhost/postgres?host=remoto.com", "postgresql://localhost/postgres?hostaddr=10.0.0.1", "postgresql:///postgres", "postgresql://%2Ftmp/postgres", "https://localhost/postgres",
    "host=remoto.com dbname=postgres", "service=producao", "postgresql://localhost/host=remoto.com", "postgresql://localhost/postgresql:%2F%2Fremoto.com%2Fx",
  ])("recusa %s", (url) => {
    expect(() => localPsql(url, bare)).toThrow("E2E_DB_URL recusada");
  });
  it("ignora PG* do terminal", () => {
    const { env } = localPsql("postgresql://u:p%40ss@localhost/postgres", { ...bare, PATH: "/bin", PGHOST: "remoto", PGHOSTADDR: "10.0.0.1", PGSERVICE: "producao", PGOPTIONS: "-c x=1", PGPASSWORD: "outra" });
    expect(env).toEqual({ ...bare, PATH: "/bin", PGPASSWORD: "p@ss" });
  });
});
