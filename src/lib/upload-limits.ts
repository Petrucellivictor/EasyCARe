/** Soma dos arquivos de um envio. O banco repete o limite em request_uploads e take_uploads. */
export const MAX_UPLOAD_TOTAL_BYTES = 30 * 1024 * 1024;
/**
 * A partir desta soma os arquivos vão direto ao Storage. Abaixo, seguem no próprio formulário.
 * Hospedagens recusam corpo de requisição grande (Vercel: 4,5 MB); a folga cobre os textos.
 */
export const DIRECT_UPLOAD_FROM_BYTES = 4_000_000;
/** Campo do formulário com as referências dos arquivos enviados direto (JSON: campo, id e nome). */
export const UPLOAD_REF_FIELD = "__envio";
