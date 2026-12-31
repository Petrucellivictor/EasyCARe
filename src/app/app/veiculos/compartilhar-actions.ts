"use server";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/auth";
import { accessError } from "@/lib/telemetry/access";
import { env } from "@/lib/env";
import { dbErrorMessage } from "@/lib/validation";
import { getVehicleOr404 } from "@/lib/vehicles";
import { hashToken, newToken } from "@/lib/tokens";
import { SHARE_DURATIONS } from "@/lib/share";
import type { ActionState } from "./actions";

export type ShareState = { error?: string; ok?: string; url?: string } | undefined;

/** Gera um link do histórico. O token aparece só agora; o banco guarda apenas o hash. */
export async function createShareLink(vehicleId: string, _: ShareState, form: FormData): Promise<ShareState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Seu papel nesta conta não permite compartilhar o histórico.");
  if (no) return { error: no };
  const days = Number(form.get("days"));
  if (!SHARE_DURATIONS.some((d) => d === days)) return { error: "Escolha a validade do link." };
  const label = String(form.get("label") ?? "").trim().slice(0, 80);
  const token = newToken();
  const { error } = await ctx.supabase.from("vehicle_share_links").insert({
    vehicle_id: vehicle.id, org_id: vehicle.org_id, token_hash: hashToken(token), label: label || null,
    include_costs: form.get("include_costs") === "on", show_plate: form.get("show_plate") === "on",
    expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
  });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return { ok: "Link criado. Copie agora: por segurança, ele não é exibido de novo.", url: new URL(`/historico/${token}`, env.appUrl).toString() };
}

export async function revokeShareLink(vehicleId: string, linkId: string): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const { data, error } = await ctx.supabase.from("vehicle_share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", linkId).eq("vehicle_id", vehicle.id).is("revoked_at", null).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!data?.length) return { error: "Link não encontrado ou já revogado." };
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return { ok: "Link revogado. Quem tiver o endereço não verá mais o histórico." };
}
