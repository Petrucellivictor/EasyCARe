type DbError = { code?: string; message: string };
export type DbResult<T> = { data: T; error: null } | { data: null; error: DbError };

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
