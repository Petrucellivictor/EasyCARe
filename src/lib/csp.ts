/**
 * Política de segurança de conteúdo. O nonce muda a cada página, então toda página
 * precisa ser gerada na hora da visita (`await connection()` nas que seriam estáticas).
 * O Next lê o nonce do cabeçalho da requisição e o aplica nos próprios scripts.
 */

/** SHA-256 do script de tema em app/layout.tsx. tests/unit/csp.test.ts acusa se um mudar sem o outro. */
export const THEME_BOOT_HASH = "sha256-dV90gG+lvfJmdbBVYNa8UV8BW1PUVrWNx/uo40ZrfrE=";

export function buildCsp(nonce: string, o: { supabaseUrl?: string; https: boolean; dev: boolean }): string {
  const api = o.supabaseUrl ? new URL(o.supabaseUrl).origin : "";
  const realtime = api.replace(/^http/, "ws");
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`, "'strict-dynamic'", `'${THEME_BOOT_HASH}'`, o.dev ? "'unsafe-eval'" : ""],
    // Medidores e gráficos usam o atributo style, que não aceita nonce.
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:", api],
    ["font-src", "'self'"],
    ["connect-src", "'self'", api, realtime, o.dev ? "ws:" : ""],
    ["worker-src", "'self'"],
    ["manifest-src", "'self'"],
    ["frame-src", "'none'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    // Sem JavaScript, o formulário de contratação é enviado direto e segue para a fatura do Asaas.
    ["form-action", "'self'", "https://*.asaas.com"],
    ["frame-ancestors", "'none'"],
  ];
  if (o.https) directives.push(["upgrade-insecure-requests"]);
  return directives.map((d) => d.filter(Boolean).join(" ")).join("; ");
}
