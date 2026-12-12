"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/validation";
import { notifyUsers, orgDecisionMakers, workshopStaff } from "@/lib/notifications/inapp";

type State = { error?: string; ok?: string } | undefined;

/** Mensagem no chat da OS (cliente ↔ oficina). Autorização pelo RLS. */
export async function sendSoMessage(_: State, form: FormData): Promise<State> {
  const p = z.object({ so: z.uuid(), body: z.string().trim().min(1, "Escreva a mensagem.").max(5000), back: z.string().startsWith("/app/") })
    .safeParse({ so: form.get("so"), body: form.get("body"), back: form.get("back") });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const ctx = await getContext();
  const { data: so } = await ctx.supabase.from("service_orders").select("id, number, workshop_id, vehicle_id, vehicles(org_id)").eq("id", p.data.so).maybeSingle();
  const order = so as unknown as { id: string; number: number; workshop_id: string; vehicle_id: string; vehicles: { org_id: string } | null } | null;
  if (!order?.vehicles) return { error: "OS não encontrada." };

  let { data: conv } = await ctx.supabase.from("chat_conversations").select("id").eq("service_order_id", order.id).maybeSingle();
  if (!conv) {
    const { data, error } = await ctx.supabase.from("chat_conversations").insert({
      workshop_id: order.workshop_id, org_id: order.vehicles.org_id, vehicle_id: order.vehicle_id, service_order_id: order.id,
    }).select("id").single();
    if (error) return { error: dbErrorMessage(error.message) };
    conv = data;
  }
  const { error } = await ctx.supabase.from("chat_messages").insert({ conversation_id: conv.id, sender_id: ctx.user.id, body: p.data.body });
  if (error) return { error: dbErrorMessage(error.message) };

  const fromWorkshop = p.data.back.startsWith("/app/oficina/");
  const recipients = fromWorkshop ? await orgDecisionMakers(order.vehicles.org_id) : await workshopStaff(order.workshop_id);
  await notifyUsers(recipients.filter((id) => id !== ctx.user.id), {
    kind: "chat", title: `Nova mensagem na OS ${order.number}`, body: p.data.body.slice(0, 140),
    link: fromWorkshop ? `/app/agendamentos/os/${order.id}` : `/app/oficina/os/${order.id}`,
    orgId: order.vehicles.org_id, vehicleId: order.vehicle_id,
  });
  revalidatePath(p.data.back);
  return { ok: "Mensagem enviada." };
}
