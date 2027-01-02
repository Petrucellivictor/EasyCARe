import { admin } from "./db";
import { required } from "./env";
import { sql } from "./local-db";

/**
 * O banco protege o dono da oficina (WORKSHOP_OWNER_LOCKED), orçamento respondido e vistoria assinada, então a API
 * nunca apagava oficina de teste. Direto no Postgres local e só para as contas desta execução: uma transação, com as
 * travas de volta no fim. Oficina que falhe não segura as outras e aparece no terminal.
 */
function deleteWorkshops(prefix: string) {
  if (!/^e2e-[a-z0-9]+-$/.test(prefix)) throw new Error("Prefixo inválido.");
  const locks = ["service_order_items", "checklists", "checklist_items", "checklist_photos"];
  sql(`do $$
    declare w uuid;
    begin
      perform set_config('easycare.anonymize', 'on', true);
      ${locks.map((t) => `alter table public.${t} disable trigger user;`).join("\n      ")}
      for w in select e.workshop_id from public.workshop_employees e join auth.users u on u.id = e.user_id where e.role = 'owner' and starts_with(u.email, '${prefix}') loop
        begin
          delete from public.service_orders where workshop_id = w;
          -- Clientes sem o app: a conta deles só existe nesta oficina.
          delete from public.appointments where workshop_id = w;
          delete from public.workshop_customers where workshop_id = w;
          delete from public.organizations where walk_in_workshop_id = w;
          delete from public.workshops where id = w;
        exception when others then raise warning 'oficina de teste % ficou: %', w, sqlerrm;
        end;
      end loop;
      ${locks.map((t) => `alter table public.${t} enable trigger user;`).join("\n      ")}
    end $$`);
}

/**
 * Limpeza dos dados desta execução, no melhor esforço. A auditoria não pode ser
 * apagada e segura alguns usuários; nesse caso os anúncios saem do ar.
 */
export default async function teardown() {
  const prefix = `e2e-${required("E2E_RUN")}-`;
  const db = admin();
  const users: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data.users.length) break;
    users.push(...data.users.filter((u) => u.email?.startsWith(prefix)).map((u) => u.id));
    if (data.users.length < 1000) break;
  }
  if (!users.length) return;
  const { data: orgs } = await db.from("organizations").select("id").in("owner_id", users);
  const orgIds = ((orgs ?? []) as { id: string }[]).map((o) => o.id);
  const { data: staff } = await db.from("workshop_employees").select("workshop_id").in("user_id", users).eq("role", "owner");
  const workshops = ((staff ?? []) as { workshop_id: string }[]).map((w) => w.workshop_id);
  if (workshops.length) await db.from("workshops").update({ status: "pending" }).in("id", workshops);
  if (orgIds.length) {
    await db.from("vehicle_listings").update({ status: "removed" }).in("org_id", orgIds).in("status", ["draft", "pending_verification", "published", "paused"]);
    await db.from("vehicles").update({ archived_at: new Date().toISOString() }).in("org_id", orgIds).is("archived_at", null);
  }
  await db.from("profiles").update({ platform_role: "user" }).in("id", users).neq("platform_role", "user");
  try { deleteWorkshops(prefix); } catch (e) { console.warn("Oficinas de teste não foram apagadas:", e instanceof Error ? e.message : e); }
  for (const id of orgIds) await db.from("organizations").delete().eq("id", id);
  await Promise.all(users.map((id) => db.auth.admin.deleteUser(id).catch(() => undefined)));
}
