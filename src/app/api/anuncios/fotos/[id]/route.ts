import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";
import { isUuid } from "@/lib/listings";
import { PHOTO_BUCKET } from "@/lib/listings-server";

/**
 * Foto de anúncio. O bucket é privado: qualquer pessoa recebe uma URL assinada curta
 * só se o anúncio estiver publicado; nos demais estados vale o RLS (conta dona e moderação).
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Foto inválida" }, { status: 400 });
  if (!serverEnv.supabaseSecretKey) return NextResponse.json({ error: "Fotos indisponíveis" }, { status: 503 });
  const admin = createAdminClient();
  const { data } = await admin.from("listing_photos").select("storage_path, vehicle_listings!inner(status)").eq("id", id).eq("vehicle_listings.status", "published").maybeSingle<{ storage_path: string }>();
  let path = data?.storage_path;
  const isPublic = Boolean(path);
  if (!path) {
    const own = await (await createClient()).from("listing_photos").select("storage_path").eq("id", id).maybeSingle<{ storage_path: string }>();
    path = own.data?.storage_path;
  }
  if (!path) return NextResponse.json({ error: "Foto não encontrada" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const signed = await admin.storage.from(PHOTO_BUCKET).createSignedUrl(path, 300);
  if (signed.error) return NextResponse.json({ error: "Foto não encontrada" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return NextResponse.redirect(signed.data.signedUrl, { status: 302, headers: { "Cache-Control": isPublic ? "private, max-age=120" : "no-store" } });
}
