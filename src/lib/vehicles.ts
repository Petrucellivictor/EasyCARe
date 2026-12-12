import "server-only";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { recomputeVehicleSchedules } from "@/lib/maintenance/service";
import { safeFileName } from "@/lib/validation";
import type { Vehicle } from "@/lib/types";

export const BUCKET = "vehicle-files";

/** Carrega o veículo pelo cliente do usuário (RLS): sem acesso → 404. */
export async function getVehicleOr404(supabase: SupabaseClient, id: string): Promise<Vehicle> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data } = await supabase.from("vehicles").select("*").eq("id", id).maybeSingle<Vehicle>();
  if (!data) notFound();
  return data;
}

/** Recalcula previsões. Chamar somente após validar acesso do usuário ao veículo. */
export async function safeRecompute(vehicleId: string) {
  try {
    await recomputeVehicleSchedules(createAdminClient(), vehicleId);
    return true;
  } catch (e) {
    console.error("[easycare] recompute falhou", vehicleId, e);
    return false;
  }
}

export function storagePath(orgId: string, vehicleId: string, fileName: string) {
  return `${orgId}/${vehicleId}/${randomUUID()}-${safeFileName(fileName)}`;
}

export async function uploadToStorage(supabase: SupabaseClient, path: string, file: File) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  return error;
}
