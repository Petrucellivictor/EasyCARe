"use server";
import { getContext } from "@/lib/auth";
import { lookupCep, lookupCnpj, type Address, type Company, type Lookup } from "@/lib/lookup";

// Só quem está com a conta aberta consulta: as rotas não viram um atalho público para os serviços.
export async function findCep(cep: string): Promise<Lookup<Address>> {
  await getContext();
  return lookupCep(String(cep).slice(0, 20));
}
export async function findCnpj(cnpj: string): Promise<Lookup<Company>> {
  await getContext();
  return lookupCnpj(String(cnpj).slice(0, 30));
}
