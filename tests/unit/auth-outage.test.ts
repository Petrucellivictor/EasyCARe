import { describe, expect, it } from "vitest";
import { AuthRetryableFetchError, AuthApiError, AuthSessionMissingError } from "@supabase/supabase-js";
import { AUTH_DOWN_MESSAGE, AuthUnavailableError, isAuthOutage, sessionMessage, sessionNeed } from "@/lib/session-ended";

describe("falha temporária do login", () => {
  it("queda, limite e erro do servidor não são sessão encerrada", () => {
    expect(isAuthOutage(new AuthRetryableFetchError("fetch failed", 0))).toBe(true);
    expect(isAuthOutage(new AuthApiError("limite", 429, "over_request_rate_limit"))).toBe(true);
    expect(isAuthOutage(new AuthApiError("erro", 500, undefined))).toBe(true);
  });
  it("sessão ausente ou recusada continua sendo sessão encerrada", () => {
    expect(isAuthOutage(new AuthSessionMissingError())).toBe(false);
    expect(isAuthOutage(new AuthApiError("sessão", 403, "session_not_found"))).toBe(false);
    expect(isAuthOutage(null)).toBe(false);
  });
  it("a mensagem não manda entrar de novo", () => {
    const e = new AuthUnavailableError();
    expect(sessionMessage(e)).toBe(AUTH_DOWN_MESSAGE);
    expect(sessionNeed(e)).toBeNull();
  });
});
