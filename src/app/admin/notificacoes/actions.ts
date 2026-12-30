"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { announcementSchema, type AnnouncementInput } from "@/lib/fleet/announcements";
import { dbErrorMessage } from "@/lib/validation";

const read = (form: FormData) => announcementSchema.safeParse(Object.fromEntries(["title", "body", "link", "segment", "plan"].map((k) => [k, String(form.get(k) ?? "")])));
export type ComposeState = { step: "edit"; values?: Partial<AnnouncementInput>; error?: string } | { step: "confirm"; id: string; values: AnnouncementInput; recipients: number; error?: string } | { step: "sent"; recipients: number };

/** Um só fluxo: escrever, conferir quantas pessoas recebem, enviar. O id nasce na conferência, então repetir o envio não duplica. */
export async function compose(prev: ComposeState, form: FormData): Promise<ComposeState> {
  const ctx = await requireStaff(["admin", "support"]);
  const intent = form.get("intent");
  if (intent === "new") return { step: "edit" };
  if (intent === "back") return { step: "edit", values: prev.step === "confirm" ? prev.values : undefined };
  const p = read(form);
  if (!p.success) return { step: "edit", values: Object.fromEntries(["title", "body", "link", "segment", "plan"].map((k) => [k, String(form.get(k) ?? "")])) as Partial<AnnouncementInput>, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const v = p.data;
  const plan = v.segment === "plan" ? v.plan : null;
  if (intent === "send") {
    const id = z.uuid().safeParse(form.get("id"));
    if (!id.success) return { step: "edit", values: v, error: "Confira o comunicado de novo." };
    const { data, error } = await ctx.supabase.rpc("admin_send_announcement", { p_id: id.data, p_title: v.title, p_body: v.body, p_link: v.link, p_segment: v.segment, p_plan: plan });
    if (error) return { step: "confirm", id: id.data, values: v, recipients: prev.step === "confirm" ? prev.recipients : 0, error: dbErrorMessage(error.message) };
    revalidatePath("/admin/notificacoes");
    return { step: "sent", recipients: Number(data) };
  }
  const { data, error } = await ctx.supabase.rpc("admin_announcement_audience", { p_segment: v.segment, p_plan: plan });
  if (error) return { step: "edit", values: v, error: dbErrorMessage(error.message) };
  if (Number(data) === 0) return { step: "edit", values: v, error: "Ninguém faz parte desse público no momento." };
  return { step: "confirm", id: crypto.randomUUID(), values: v, recipients: Number(data) };
}
