import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/auth";
import type { Workshop, WorkshopRole, WorkshopStatus } from "@/lib/types";

export const ACTIVE_WS_COOKIE = "ec_ws";

export interface WorkshopMembership { workshop_id: string; role: WorkshopRole; workshops: { id: string; name: string; status: WorkshopStatus } }

export const getWorkshopMemberships = cache(async (): Promise<WorkshopMembership[]> => {
  const ctx = await getContext();
  const { data } = await ctx.supabase.from("workshop_employees")
    .select("workshop_id, role, workshops(id, name, status)").eq("user_id", ctx.user.id).eq("is_active", true);
  return (data ?? []) as unknown as WorkshopMembership[];
});

/** Oficina ativa do usuário. Sem oficina → tela de cadastro. */
export const requireWorkshop = cache(async () => {
  const ctx = await getContext();
  const list = await getWorkshopMemberships();
  if (list.length === 0) redirect("/app/oficina/cadastro");
  const wanted = (await cookies()).get(ACTIVE_WS_COOKIE)?.value;
  const active = list.find((m) => m.workshop_id === wanted) ?? list[0];
  const { data } = await ctx.supabase.from("workshops").select("*").eq("id", active.workshop_id).single();
  return { ...ctx, workshop: data as Workshop, wsRole: active.role, workshops: list };
});

/** Quem registra e consulta o dinheiro da oficina. Anular é só de responsável e gerente. */
export const canReceive = (r: WorkshopRole) => canManageWorkshop(r) || r === "attendant";
export const canManageWorkshop = (r: WorkshopRole) => r === "owner" || r === "manager";
