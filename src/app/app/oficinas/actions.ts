"use server";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { readFilters, searchWorkshops, type WorkshopFilters, type WorkshopResult } from "@/lib/workshop-search";

/** Busca ordenada por distância. A posição chega arredondada e não é armazenada. */
export async function searchNearby(filters: WorkshopFilters, lat: number, lng: number): Promise<{ list?: WorkshopResult[]; error?: string }> {
  const p = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).safeParse({ lat, lng });
  if (!p.success) return { error: "Localização inválida." };
  const ctx = await getContext();
  const f = readFilters({ ...filters, abertas: filters.abertas ? "1" : "" });
  try {
    return { list: await searchWorkshops(ctx.supabase, f, p.data) };
  } catch {
    return { error: "Não foi possível buscar as oficinas agora." };
  }
}
