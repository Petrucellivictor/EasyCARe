"use server";
import { getContext } from "@/lib/auth";
import { lookupCep, lookupCnpj, type Address, type Company, type Lookup } from "@/lib/lookup";
import { createAdminClient } from "@/lib/supabase/admin";

const PER_MINUTE = 12;
const BUSY = { ok: false, error: "Muitas consultas em pouco tempo. Espere um minuto ou preencha à mão." } as const;
/** Só quem está com a conta aberta consulta, e com limite por pessoa: os serviços são gratuitos e bloqueariam o servidor inteiro. */
async function allowed(): Promise<boolean> {
  const ctx = await getContext();
  const { data, error } = await createAdminClient().rpc("rate_hit", { p_bucket: `lookup:${ctx.user.id}`, p_limit: PER_MINUTE });
  if (error) console.error("[easycare] limite de consultas", error.message);
  return !error && typeof data === "number" && data >= 0;
}

export async function findCep(cep: string): Promise<Lookup<Address>> {
  return (await allowed()) ? lookupCep(String(cep).slice(0, 20)) : BUSY;
}
export async function findCnpj(cnpj: string): Promise<Lookup<Company>> {
  return (await allowed()) ? lookupCnpj(String(cnpj).slice(0, 30)) : BUSY;
}
