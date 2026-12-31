import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { ACCESS_CHECK_FAILED, accessError, vehicleAccess } from "@/lib/telemetry/access";

const client = (r: { data: boolean | null; error: { message: string } | null }) => ({ rpc: async () => r }) as unknown as SupabaseClient;
afterEach(() => vi.restoreAllMocks());

describe("permissão no veículo", () => {
  it("falha na consulta não vira falta de permissão", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = client({ data: null, error: { message: "timeout" } });
    await expect(vehicleAccess(broken, "v")).rejects.toThrow();
    expect(await accessError(broken, "v", "log", "Sem permissão.")).toBe(ACCESS_CHECK_FAILED);
  });
  it("segue quando pode e devolve a mensagem quando não pode", async () => {
    expect(await accessError(client({ data: true, error: null }), "v", "manage", "Sem permissão.")).toBeNull();
    expect(await accessError(client({ data: false, error: null }), "v", "manage", "Sem permissão.")).toBe("Sem permissão.");
  });
});
