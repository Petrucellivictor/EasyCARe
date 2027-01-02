import "server-only";
import { z } from "zod";
import { isValidCnpj, maskCep, maskPhone, normalizeCnpj } from "@/lib/br-forms";
import { serverEnv } from "@/lib/env";

/**
 * Preenchimento automático: endereço pelo CEP (ViaCEP) e dados públicos da empresa pelo CNPJ (BrasilAPI).
 * Os dois serviços são gratuitos e sem chave. Só o CEP ou o CNPJ sai daqui. Se falharem, a pessoa preenche à mão.
 */
export interface Address { street: string; district: string; city: string; state: string }
export interface Company extends Address { legal_name: string; name: string; number: string; postal_code: string; phone: string; email: string }
export type Lookup<T> = { ok: true; data: T } | { ok: false; error: string };

const text = z.string().nullish().transform((v) => (v ?? "").trim());
const cepSchema = z.object({ logradouro: text, bairro: text, localidade: text, uf: text });
const cnpjSchema = z.object({
  razao_social: text, nome_fantasia: text, descricao_tipo_de_logradouro: text, logradouro: text, numero: text, bairro: text, municipio: text, uf: text,
  cep: z.union([z.string(), z.number()]).nullish().transform((v) => String(v ?? "").padStart(v ? 8 : 0, "0")), ddd_telefone_1: text, email: text,
});

/** Cada CEP ou CNPJ é consultado no máximo uma vez por dia; as respostas ficam no cache do servidor. */
async function getJson(url: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6000), next: { revalidate: 86_400 } });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const DOWN = "A consulta está fora do ar agora. Preencha à mão.";

export async function lookupCep(raw: string): Promise<Lookup<Address>> {
  const cep = raw.replace(/\D/g, "");
  if (cep.length !== 8) return { ok: false, error: "O CEP tem 8 números." };
  try {
    const { status, body } = await getJson(`${serverEnv.cepBaseUrl}/${cep}/json/`);
    // O ViaCEP responde 200 com { erro: true } quando o CEP não existe.
    if (status === 200 && typeof body === "object" && body !== null && "erro" in body) return { ok: false, error: "CEP não encontrado. Confira ou preencha o endereço à mão." };
    const p = cepSchema.safeParse(body);
    if (status !== 200 || !p.success || !p.data.localidade) return { ok: false, error: DOWN };
    return { ok: true, data: { street: p.data.logradouro, district: p.data.bairro, city: p.data.localidade, state: p.data.uf } };
  } catch (e) {
    console.error("[easycare] consulta de CEP", e instanceof Error ? e.name : "falhou");
    return { ok: false, error: DOWN };
  }
}

/** O nome empresarial de MEI pode terminar com o CPF do dono: ele não entra em campo que aparece para outras pessoas. */
export const withoutCpf = (v: string): string => v.replace(/(?<!\d)\d{3}[.\s]?\d{3}[.\s]?\d{3}[-.\s]?\d{2}(?!\d)/g, "").replace(/\s{2,}/g, " ").trim();

/** A Receita devolve tudo em maiúsculas: "RUA DAS FLORES" vira "Rua das Flores". */
export function titleCase(v: string): string {
  return v.toLocaleLowerCase("pt-BR").replace(/(^|[\s(/.-])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase("pt-BR"))
    .replace(/ (De|Da|Do|Das|Dos|E) (?=\S)/g, (m) => m.toLowerCase());
}

export async function lookupCnpj(raw: string): Promise<Lookup<Company>> {
  const cnpj = normalizeCnpj(raw);
  if (!isValidCnpj(cnpj)) return { ok: false, error: "Este CNPJ não é válido. Confira os números." };
  try {
    const { status, body } = await getJson(`${serverEnv.cnpjBaseUrl}/${cnpj}`);
    if (status === 404) return { ok: false, error: "CNPJ não encontrado na base pública. Preencha à mão." };
    const p = cnpjSchema.safeParse(body);
    if (status !== 200 || !p.success || !p.data.razao_social) return { ok: false, error: DOWN };
    const d = p.data;
    return { ok: true, data: {
      legal_name: withoutCpf(d.razao_social), name: titleCase(withoutCpf(d.nome_fantasia || d.razao_social)), street: titleCase([d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(" ")),
      number: d.numero, district: titleCase(d.bairro), city: titleCase(d.municipio), state: d.uf.toUpperCase(), postal_code: maskCep(d.cep), phone: maskPhone(d.ddd_telefone_1), email: d.email.toLowerCase(),
    } };
  } catch (e) {
    console.error("[easycare] consulta de CNPJ", e instanceof Error ? e.name : "falhou");
    return { ok: false, error: DOWN };
  }
}
