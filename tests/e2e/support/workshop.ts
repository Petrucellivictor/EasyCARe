import { admin, clientFor, createUser, must, type TestUser } from "./db";

const OPEN: [string, string][] = [["00:00", "24:00"]];
/** Oficina aprovada, aberta todos os dias, com um serviço. Para testes que não são sobre o cadastro. */
export async function createWorkshop(label: string): Promise<{ owner: TestUser; id: string; name: string }> {
  const owner = await createUser(label, { name: "Dona da Oficina" });
  const name = `Oficina ${label} ${owner.id.slice(0, 8)}`;
  const id = (await must((await clientFor(owner)).rpc("create_workshop", {
    p_name: name, p_legal_name: null, p_cnpj: null, p_phone: "1133334444", p_email: null, p_street: "Rua A", p_number: "10", p_district: "Centro",
    p_city: "Campinas", p_state: "SP", p_postal_code: null, p_description: null, p_specialties: ["freios"], p_vehicle_types: ["car", "motorcycle"],
  }))) as string;
  const hours = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, OPEN]));
  await must(admin().from("workshops").update({ status: "approved", opening_hours: hours }).eq("id", id).select("id"));
  await must(admin().from("workshop_services").insert({ workshop_id: id, name: "Troca de óleo", duration_minutes: 60, price_from_cents: 15000 }).select("id"));
  return { owner, id, name };
}
