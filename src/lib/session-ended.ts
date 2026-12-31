/**
 * Sessão encerrada (ou código das duas etapas pendente) durante uma server action. O servidor recusa com um erro de
 * `digest` conhecido, a única parte que o Next entrega ao navegador; o formulário vira mensagem e os campos ficam.
 */
export const SESSION_DIGEST = { login: "EASYCARE_SESSAO_ENCERRADA", mfa: "EASYCARE_CODIGO_PENDENTE" } as const;
export type SessionNeed = keyof typeof SESSION_DIGEST;

/** O serviço de login não respondeu: não se sabe se a sessão vale, então ninguém é mandado para entrar de novo. */
export const AUTH_DOWN_DIGEST = "EASYCARE_LOGIN_FORA_DO_AR";
export const AUTH_DOWN_MESSAGE = "Não foi possível confirmar a sua sessão agora e nada foi gravado. Tente de novo em instantes.";
export class AuthUnavailableError extends Error {
  readonly digest = AUTH_DOWN_DIGEST;
  constructor() { super(AUTH_DOWN_MESSAGE); }
}
/** Queda de rede, limite de pedidos ou erro do servidor. Sessão inválida vem como 4xx ou sem status. */
export function isAuthOutage(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("name" in error && error.name === "AuthRetryableFetchError") return true;
  return "status" in error && typeof error.status === "number" && (error.status === 429 || error.status >= 500);
}

export const SESSION_MESSAGE: Record<SessionNeed, string> = {
  login: "Sua sessão terminou e nada foi gravado. Entre de novo em outra aba e volte aqui para tentar outra vez.",
  mfa: "Falta confirmar o código do autenticador e nada foi gravado. Confirme em outra aba e volte aqui para tentar outra vez.",
};
export const SESSION_PATH: Record<SessionNeed, string> = { login: "/entrar", mfa: "/entrar/mfa" };

/** Preenchido pelo proxy em toda requisição de página; o que vier do navegador é descartado. */
export const PATH_HEADER = "x-easycare-path";

export class SessionEndedError extends Error {
  readonly digest: string;
  constructor(need: SessionNeed) {
    super(SESSION_MESSAGE[need]);
    this.digest = SESSION_DIGEST[need];
  }
}

const NEEDS = ["login", "mfa"] as const;

/** O que falta para continuar, se o erro for de sessão. */
export function sessionNeed(error: unknown): SessionNeed | null {
  if (typeof error !== "object" || error === null || !("digest" in error)) return null;
  return NEEDS.find((n) => SESSION_DIGEST[n] === error.digest) ?? null;
}
export function sessionMessage(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "digest" in error && error.digest === AUTH_DOWN_DIGEST) return AUTH_DOWN_MESSAGE;
  const need = sessionNeed(error);
  return need && SESSION_MESSAGE[need];
}
/** O caminho de volta para quem mostra a mensagem como texto. */
export const needOfMessage = (message: string): SessionNeed | null => NEEDS.find((n) => message.includes(SESSION_MESSAGE[n])) ?? null;

export const loginHref = (need: SessionNeed, next: string) => `${SESSION_PATH[need]}?next=${encodeURIComponent(next)}`;

/** Para actions chamadas fora de formulário: sessão encerrada vira `{ error }`; qualquer outro erro segue. */
export async function orSessionError<T>(call: Promise<T>): Promise<T | { error: string }> {
  try { return await call; } catch (e) {
    const error = sessionMessage(e);
    if (!error) throw e;
    return { error };
  }
}
