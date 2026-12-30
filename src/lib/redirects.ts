/**
 * Destino interno seguro para `?next=`. Aceita só caminhos do próprio site:
 * recusa outro endereço, `//site`, barra invertida (o navegador a trata como
 * barra) e caracteres de controle (o navegador os remove antes de abrir).
 */
const BASE = "http://interno.invalid";

export function safeNext(next: unknown, fallback = "/app"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.length > 2000) return fallback;
  // Barra invertida e caracteres de controle.
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  let url: URL;
  try { url = new URL(next, BASE); } catch { return fallback; }
  // Depois de resolver "..", o caminho também não pode virar "//outro-site".
  if (url.origin !== BASE || url.pathname.startsWith("//")) return fallback;
  return url.pathname + url.search + url.hash;
}

/**
 * Destino vindo do modelo de e-mail. Lá só existe o endereço completo de retorno
 * (`https://site/auth/confirm?next=/app`): aproveita apenas o `next` de dentro dele.
 */
export function safeEmailNext(next: unknown, fallback = "/app"): string {
  if (typeof next === "string" && /^https?:\/\//i.test(next)) {
    try { return safeNext(new URL(next).searchParams.get("next"), fallback); } catch { return fallback; }
  }
  return safeNext(next, fallback);
}
