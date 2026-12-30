import { admin } from "./db";
import { required } from "./env";

/**
 * Limpeza dos dados desta execução, no melhor esforço. A auditoria não pode ser
 * apagada e segura alguns usuários; nesse caso anúncios e oficinas saem do ar.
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
  if (workshops.length) await db.from("workshops").update({ status: "suspended" }).in("id", workshops);
  if (orgIds.length) {
    await db.from("vehicle_listings").update({ status: "removed" }).in("org_id", orgIds).in("status", ["draft", "pending_verification", "published", "paused"]);
    await db.from("vehicles").update({ archived_at: new Date().toISOString() }).in("org_id", orgIds).is("archived_at", null);
  }
  await db.from("profiles").update({ platform_role: "user" }).in("id", users).neq("platform_role", "user");
  for (const id of workshops) await db.from("workshops").delete().eq("id", id);
  for (const id of orgIds) await db.from("organizations").delete().eq("id", id);
  await Promise.all(users.map((id) => db.auth.admin.deleteUser(id).catch(() => undefined)));
}
