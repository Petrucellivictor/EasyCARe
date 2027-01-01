"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACTIVE_ORG_COOKIE, getContext } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/validation";
import { inviteErrorCode } from "@/lib/invites";
import { hashToken, newToken } from "@/lib/tokens";
import { env, integrations } from "@/lib/env";
import { sendEmail } from "@/lib/notifications/channels";
import { ROLE_LABEL } from "@/lib/labels";
import type { OrgRole } from "@/lib/types";

type State = { error?: string; ok?: string } | undefined;
const ROLES = ["admin", "manager", "driver", "viewer"] as const;
const isAdmin = (r: OrgRole) => r === "owner" || r === "admin";

async function setActiveOrg(orgId: string) {
  (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
}

export async function switchOrg(form: FormData) {
  const ctx = await getContext();
  const id = String(form.get("org_id") ?? "");
  if (!ctx.memberships.some((m) => m.org_id === id)) return;
  await setActiveOrg(id);
  revalidatePath("/app", "layout");
  redirect("/app");
}

export async function createOrg(_: State, form: FormData): Promise<State> {
  const parsed = z.object({
    name: z.string().trim().min(2, "Informe o nome.").max(120),
    kind: z.enum(["family", "company"]),
  }).safeParse({ name: form.get("name"), kind: form.get("kind") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("create_organization", { p_name: parsed.data.name, p_kind: parsed.data.kind });
  if (error || typeof data !== "string") return { error: dbErrorMessage(error?.message) };
  await setActiveOrg(data);
  revalidatePath("/app", "layout");
  redirect("/app/conta?nova=1");
}

export async function renameOrg(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  if (!isAdmin(ctx.role)) return { error: "Somente o titular ou administradores alteram a conta." };
  const name = z.string().trim().min(2).max(120).safeParse(form.get("name"));
  if (!name.success) return { error: "Informe um nome entre 2 e 120 caracteres." };
  const { error } = await ctx.supabase.from("organizations").update({ name: name.data }).eq("id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app", "layout");
  return { ok: "Nome atualizado." };
}

export async function inviteMember(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  if (!isAdmin(ctx.role)) return { error: "Somente o titular ou administradores convidam pessoas." };
  const parsed = z.object({
    email: z.email("E-mail inválido.").transform((e) => e.trim().toLowerCase()),
    role: z.enum(ROLES),
  }).safeParse({ email: String(form.get("email") ?? "").trim(), role: form.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  // convite expirado para o mesmo e-mail é substituído
  await ctx.supabase.from("organization_invitations").delete()
    .eq("org_id", ctx.org.id).eq("email", parsed.data.email).is("accepted_at", null).lt("expires_at", new Date().toISOString());

  const token = newToken();
  const { error } = await ctx.supabase.from("organization_invitations").insert({
    org_id: ctx.org.id, email: parsed.data.email, role: parsed.data.role, token_hash: hashToken(token), invited_by: ctx.user.id,
  });
  if (error) return { error: dbErrorMessage(error.message) };

  const link = `${env.appUrl}/convite/${token}`;
  revalidatePath("/app/conta");
  if (integrations.email) {
    const inviter = ctx.profile?.full_name ?? "Alguém";
    const r = await sendEmail(parsed.data.email, `Convite para ${ctx.org.name} no EasyCARe`,
      `${inviter} convidou você para participar de "${ctx.org.name}" no EasyCARe como ${ROLE_LABEL[parsed.data.role]}.\n\nO convite vale por 7 dias.`, link);
    if (r.status === "sent") return { ok: `Convite enviado para ${parsed.data.email}.` };
  }
  return { ok: `Convite criado. O envio de e-mail não está configurado: envie este link para a pessoa (vale 7 dias e só funciona com o e-mail convidado): ${link}` };
}

export async function revokeInvite(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  if (!isAdmin(ctx.role)) return { error: "Só o titular ou um administrador cancela convites." };
  const { error } = await ctx.supabase.from("organization_invitations").delete().eq("id", String(form.get("id"))).eq("org_id", ctx.org.id).is("accepted_at", null);
  if (error) return { error: "Não foi possível cancelar o convite. Ele continua valendo. Tente de novo." };
  revalidatePath("/app/conta");
  return undefined;
}

export async function changeMemberRole(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const p = z.object({ role: z.enum(ROLES), user_id: z.uuid() }).safeParse({ role: form.get("role"), user_id: form.get("user_id") });
  if (!isAdmin(ctx.role)) return { error: "Só o titular ou um administrador muda papéis." };
  if (!p.success) return { error: "Escolha o papel." };
  const { data, error } = await ctx.supabase.from("organization_members").update({ role: p.data.role })
    .eq("org_id", ctx.org.id).eq("user_id", p.data.user_id).neq("role", "owner").select("user_id");
  if (error || !data.length) return { error: "Não foi possível mudar o papel. Atualize a página e tente de novo." };
  revalidatePath("/app/conta");
  return { ok: "Papel atualizado." };
}

export async function removeMember(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const id = z.uuid().safeParse(form.get("user_id"));
  if (!isAdmin(ctx.role) || !id.success) return { error: "Só o titular ou um administrador remove pessoas." };
  const { data, error } = await ctx.supabase.from("organization_members").delete()
    .eq("org_id", ctx.org.id).eq("user_id", id.data).neq("role", "owner").select("user_id");
  if (error || !data.length) return { error: "Não foi possível remover. Atualize a página e tente de novo." };
  revalidatePath("/app/conta");
  return { ok: "Pessoa removida." };
}

export async function leaveOrg(): Promise<State> {
  const ctx = await getContext();
  if (ctx.role === "owner") return { error: "O titular não pode sair da própria conta." };
  const { error } = await ctx.supabase.from("organization_members").delete().eq("org_id", ctx.org.id).eq("user_id", ctx.user.id);
  if (error) return { error: "Não foi possível sair da conta. Tente de novo." };
  (await cookies()).delete(ACTIVE_ORG_COOKIE);
  revalidatePath("/app", "layout");
  redirect("/app");
}

export async function acceptInvite(token: string) {
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("accept_invitation", { p_token_hash: hashToken(token) });
  if (error || typeof data !== "string") redirect(`/convite/${token}?erro=${inviteErrorCode(error?.message)}`);
  await setActiveOrg(data);
  revalidatePath("/app", "layout");
  redirect("/app?convite=aceito");
}
