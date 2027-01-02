/** Letras que a pessoa pode digitar sem acento. */
const VARIANTS = ["aáàâã", "eéê", "ií", "oóôõ", "uúü", "cç"];

/**
 * Filtro `or` do PostgREST para nome, razão social e CNPJ. Acento e maiúscula não importam, e o CNPJ vale inteiro ou em
 * parte, com ou sem pontuação. Nulo quando não há o que buscar.
 */
export function adminWorkshopFilter(raw: string | undefined): string | null {
  const q = (raw ?? "").normalize("NFC").trim().replace(/\s+/g, " ").slice(0, 100);
  if (!/[\p{L}\d]/u.test(q)) return null;
  // Só letra, número e espaço entram na expressão. O resto vira "qualquer caractere", então nada escapa do filtro.
  const pattern = [...q.toLowerCase()].map((ch) => {
    const set = VARIANTS.find((v) => v.includes(ch));
    return set ? `[${set}${set.toUpperCase()}]` : /[\p{L}\d ]/u.test(ch) ? ch : ".";
  }).join("");
  const parts = [`name.imatch."${pattern}"`, `legal_name.imatch."${pattern}"`];
  const digits = q.replace(/^cnpj\b/i, "").replace(/[\s./-]/g, "");
  // CNPJ novo tem letras: vale quando há número no meio, para não procurar CNPJ em toda palavra.
  if (/^\d{2,14}$/.test(digits) || (!/\s/.test(q.replace(/^cnpj\s*/i, "")) && /^[0-9A-Z]{8,14}$/i.test(digits) && /\d/.test(digits))) parts.push(`cnpj.like.*${digits.toUpperCase()}*`);
  return parts.join(",");
}
