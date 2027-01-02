/** Máscaras e conferência de documentos brasileiros. Funções puras, usadas na tela e no servidor. */

/** CNPJ sem pontuação. Desde julho de 2026 as 12 primeiras posições aceitam letras. */
export const normalizeCnpj = (v: string): string => v.toUpperCase().replace(/[^0-9A-Z]/g, "");

/** Dígitos verificadores pelo módulo 11 da Receita: cada caractere vale o código ASCII menos 48. */
export function isValidCnpj(raw: string): boolean {
  const v = normalizeCnpj(raw);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(v) || /^(.)\1+$/.test(v)) return false;
  const digit = (base: string) => {
    let weight = 2, sum = 0;
    for (let i = base.length - 1; i >= 0; i--) { sum += (base.charCodeAt(i) - 48) * weight; weight = weight === 9 ? 2 : weight + 1; }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const first = digit(v.slice(0, 12));
  return v.slice(12) === `${first}${digit(v.slice(0, 12) + first)}`;
}

/** Pontuação do CNPJ enquanto a pessoa digita: 12.ABC.345/01DE-35. */
export function maskCnpj(raw: string): string {
  const v = normalizeCnpj(raw).slice(0, 14);
  const parts = [v.slice(0, 2), v.slice(2, 5), v.slice(5, 8), v.slice(8, 12), v.slice(12)];
  return parts[0] + (parts[1] && `.${parts[1]}`) + (parts[2] && `.${parts[2]}`) + (parts[3] && `/${parts[3]}`) + (parts[4] && `-${parts[4]}`);
}

export function maskCep(raw: string): string {
  const v = raw.replace(/\D/g, "").slice(0, 8);
  return v.length > 5 ? `${v.slice(0, 5)}-${v.slice(5)}` : v;
}

/** (11) 91234-5678 ou (11) 1234-5678. Número com + na frente (outro país), 0800 e afins ficam como foram digitados. */
export function maskPhone(raw: string): string {
  if (/^\s*(\+|0|4004|3003)/.test(raw)) return raw;
  const all = raw.replace(/\D/g, "");
  const v = (all.length > 11 && all.startsWith("55") ? all.slice(2) : all).slice(0, 11);
  if (v.length < 3) return v;
  const split = v.length > 10 ? 7 : 6;
  return `(${v.slice(0, 2)}) ${v.slice(2, split)}${v.length > split ? `-${v.slice(split)}` : ""}`;
}
