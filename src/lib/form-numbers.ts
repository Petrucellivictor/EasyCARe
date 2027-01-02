/**
 * Números digitados em formulário. Vazio é `null` e quem chama decide o que ele vale; texto que não é número
 * ("a combinar") ou negativo vira erro do campo. Nunca troque um erro por zero.
 */
export interface FieldNumber { value: number | null; error?: string }
type Raw = FormDataEntryValue | null | undefined;

const NUMBER = /^([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:[.,](\d*))?$/;

/** "1.234,56", "1234,56" ou "1234.56". Ponto seguido de três números separa milhar. */
function parse(raw: Raw, decimals: number, invalid: string): FieldNumber {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return { value: null };
  if (/^[-−–]/.test(text)) return { value: null, error: "O valor não pode ser negativo." };
  const m = NUMBER.exec(text);
  const fraction = m?.[2] ?? "";
  if (!m || fraction.length > decimals) return { value: null, error: invalid };
  return { value: Number(`${m[1].replace(/\./g, "")}.${fraction || "0"}`) };
}

function check(n: FieldNumber, o: { min?: number; max: number; required?: string; range: string }): FieldNumber {
  if (n.error) return n;
  if (n.value === null) return o.required ? { value: null, error: o.required } : n;
  return n.value > o.max || n.value < (o.min ?? 0) ? { value: null, error: o.range } : n;
}

/** Valor em reais → centavos. `required` é a mensagem para o campo vazio; sem ela, vazio é aceito como `null`. */
export function parseMoney(raw: Raw, o: { required?: string; maxCents?: number } = {}): FieldNumber {
  const text = typeof raw === "string" ? raw.trim().replace(/^([-−–]?)\s*R\$\s*/i, "$1") : raw;
  const n = parse(text, 2, "Valor inválido. Use só números, como 1.234,56.");
  return check(n.value === null ? n : { value: Math.round(n.value * 100) }, { max: o.maxCents ?? 1_000_000_000, required: o.required, range: "Valor acima do limite." });
}

/** Quilometragem inteira. Aceita "45.000" e "45000 km". */
export function parseKm(raw: Raw, o: { required?: string; min?: number } = {}): FieldNumber {
  const n = parse(typeof raw === "string" ? raw.trim().replace(/\s*km$/i, "") : raw, 0, "Quilometragem inválida. Use só números, como 45.000.");
  return check(n, { min: o.min, max: 5_000_000, required: o.required, range: n.value === 0 ? "A quilometragem precisa ser maior que zero." : "A quilometragem pode ter no máximo 5.000.000 km." });
}

/** Horas inteiras de motor (horímetro), para jet ski e lancha. Aceita "120 h". */
export function parseHours(raw: Raw, o: { required?: string; min?: number } = {}): FieldNumber {
  const n = parse(typeof raw === "string" ? raw.trim().replace(/\s*h(oras?)?$/i, "") : raw, 0, "Horas inválidas. Use só números inteiros, como 120.");
  return check(n, { min: o.min, max: 100_000, required: o.required, range: n.value === 0 ? "As horas precisam ser mais que zero." : "As horas de motor podem ter no máximo 100.000 h." });
}

/** Leitura do painel na medida do veículo: km ou horas de motor. */
export const parseUsage = (raw: Raw, unit: "km" | "h", o: { required?: string; min?: number } = {}): FieldNumber => (unit === "h" ? parseHours(raw, o) : parseKm(raw, o));

/** Quantidade maior que zero (litros, peças). */
export function parseQuantity(raw: Raw, o: { max: number; decimals?: number; required?: string; zero?: boolean }): FieldNumber {
  const n = parse(raw, o.decimals ?? 2, "Quantidade inválida. Use só números, como 1,5.");
  return n.value === 0 && !o.zero ? { value: null, error: "A quantidade precisa ser maior que zero." } : check(n, { max: o.max, required: o.required, range: "Quantidade acima do limite." });
}

/** Número inteiro, como meses ou minutos. */
export function parseWhole(raw: Raw, o: { max: number; invalid: string }): FieldNumber {
  return check(parse(raw, 0, o.invalid), { max: o.max, range: o.invalid });
}

/** Estado de erro para a action, com a mensagem de cada campo pelo `name`, ou `null` se todos valem. */
export function numberErrors(fields: Record<string, FieldNumber>): { error: string; fieldErrors: Record<string, string> } | null {
  const bad = Object.entries(fields).flatMap(([name, f]) => (f.error ? [[name, f.error] as const] : []));
  return bad.length ? { error: bad.length === 1 ? "Nada foi salvo. Revise o campo destacado." : "Nada foi salvo. Revise os campos destacados.", fieldErrors: Object.fromEntries(bad) } : null;
}
