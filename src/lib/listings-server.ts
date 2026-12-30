import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptField } from "@/lib/crypto";
import { serverEnv } from "@/lib/env";
import { notifyUsers, orgDecisionMakers } from "@/lib/notifications/inapp";
import { parseCards, parseDetail, parseHistory, type HistorySummary, type ListingCardData, type ListingDetailData } from "@/lib/listings";

export const PHOTO_BUCKET = "listing-photos";
export const VERIFICATION_BUCKET = "listing-verification";

export async function searchListings(supabase: SupabaseClient, params: Record<string, unknown>): Promise<{ cards: ListingCardData[]; total: number }> {
  const { data, error } = await supabase.rpc("search_listings", params);
  if (error) throw new Error(`Busca de anúncios falhou: ${error.message}`);
  const cards = parseCards(data);
  return { cards, total: cards[0]?.total ?? 0 };
}

export async function getListing(supabase: SupabaseClient, id: string): Promise<{ detail: ListingDetailData; history: HistorySummary | null } | null> {
  const [d, h] = await Promise.all([supabase.rpc("listing_detail", { p_listing: id }), supabase.rpc("listing_history_summary", { p_listing: id })]);
  if (d.error) throw new Error(`Leitura do anúncio falhou: ${d.error.message}`);
  const detail = parseDetail(d.data);
  return detail ? { detail, history: parseHistory(h.data) } : null;
}

export async function favoriteIds(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase.from("listing_favorites").select("listing_id").order("created_at", { ascending: false }).limit(200);
  return ((data ?? []) as { listing_id: string }[]).map((r) => r.listing_id);
}

/** A verificação depende da chave que cifra RENAVAM e chassi (DATA_ENCRYPTION_KEY) e da chave secreta. */
export function verificationAvailable(): boolean {
  if (!serverEnv.supabaseSecretKey) return false;
  try {
    encryptField("teste");
    return true;
  } catch {
    return false;
  }
}

export const listingFilePath = (listingId: string, ext: string) => `${listingId}/${randomUUID()}.${ext}`;

/** Avisa quem administra a conta dona do anúncio. Chamar só depois de a ação passar pelo banco. */
export async function notifyListingTeam(listingId: string, n: { kind: "chat" | "system"; title: string; body: string; link?: string }) {
  if (!serverEnv.supabaseSecretKey) return;
  const { data } = await createAdminClient().from("vehicle_listings").select("org_id").eq("id", listingId).maybeSingle<{ org_id: string }>();
  if (!data) return;
  await notifyUsers(await orgDecisionMakers(data.org_id), { ...n, link: n.link ?? `/app/classificados/meus/${listingId}`, orgId: data.org_id });
}

/** Até 3 anúncios no ar, na ordem pedida, para a comparação. */
export async function getPublishedListings(supabase: SupabaseClient, ids: string[]) {
  const all = await Promise.all(ids.map((id) => getListing(supabase, id)));
  return all.filter((x) => x !== null && x.detail.status === "published") as NonNullable<Awaited<ReturnType<typeof getListing>>>[];
}
