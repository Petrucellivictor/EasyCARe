type DbError = { code?: string; message: string };
export type DbResult<T> = { data: T; error: null } | { data: null; error: DbError };

/** Tabela, função ou relação que este banco ainda não tem: site publicado antes da migration. */
const MISSING_OBJECT = new Set(["42P01", "42883", "PGRST200", "PGRST202", "PGRST205"]);
export const isMissingObject = (error: { code?: string } | null): boolean => error?.code !== undefined && MISSING_OBJECT.has(error.code);

/**
 * Devolve os dados ou lança. Consulta que falhou nunca pode aparecer como "sem dados":
 * a tela de erro (`error.tsx`) assume. "Sem linha" (`maybeSingle`) continua sendo `null`.
 * O registro leva só o código e o nome da consulta, sem dado pessoal.
 */
export function mustData<T>(result: DbResult<T>, what: string): T {
  if (result.error) {
    console.error("[banco]", what, result.error.code ?? "sem código");
    throw new Error(`Falha ao consultar: ${what}`);
  }
  return result.data as T;
}
