import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** LGPD — portabilidade/acesso: exporta os dados do titular em JSON (somente o que o RLS permite ver). */
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const uid = auth.user.id;
  const { data: orgs } = await supabase.from("organization_members").select("org_id, role, organizations(*)").eq("user_id", uid);
  const ownedOrgIds = (orgs ?? []).filter((o: { role: string }) => o.role === "owner").map((o: { org_id: string }) => o.org_id);
  const q = <T,>(p: PromiseLike<{ data: T | null }>) => p.then((r) => r.data ?? []);
  const vehicles = await q(supabase.from("vehicles").select("*").in("org_id", ownedOrgIds));
  const vIds = (vehicles as { id: string }[]).map((v) => v.id);
  const payload = {
    exported_at: new Date().toISOString(),
    account: { id: uid, email: auth.user.email, created_at: auth.user.created_at },
    profile: (await supabase.from("profiles").select("*").eq("id", uid).single()).data,
    organizations: orgs,
    vehicles,
    odometer_readings: await q(supabase.from("vehicle_odometer_readings").select("*").in("vehicle_id", vIds)),
    specifications: await q(supabase.from("vehicle_specifications").select("*").in("vehicle_id", vIds)),
    maintenance_records: await q(supabase.from("maintenance_records").select("*, maintenance_record_items(*), maintenance_record_parts(*), maintenance_attachments(file_name, doc_type, created_at)").in("vehicle_id", vIds)),
    maintenance_intervals_defined_by_you: await q(supabase.from("maintenance_intervals").select("*").in("vehicle_id", vIds)),
    documents: await q(supabase.from("vehicle_documents").select("title, doc_type, mime_type, size_bytes, expires_at, created_at").in("vehicle_id", vIds)),
    notifications: await q(supabase.from("notifications").select("*").eq("user_id", uid)),
    notification_preferences: (await supabase.from("notification_preferences").select("*").eq("user_id", uid).maybeSingle()).data,
    consents: await q(supabase.from("consents").select("*").eq("user_id", uid)),
    data_subject_requests: await q(supabase.from("data_subject_requests").select("*").eq("user_id", uid)),
    fuel_logs: await q(supabase.from("fuel_logs").select("*").in("vehicle_id", vIds)),
    deadlines: await q(supabase.from("vehicle_deadlines").select("*").in("vehicle_id", vIds)),
    pre_trip_checklists: await q(supabase.from("vehicle_checklists").select("*").in("vehicle_id", vIds)),
    appointments: await q(supabase.from("appointments").select("*").in("org_id", ownedOrgIds)),
    service_orders: await q(supabase.from("service_orders").select("*, service_order_items(*), quote_approvals(*)").in("vehicle_id", vIds)),
    warranties: await q(supabase.from("warranties").select("*").in("vehicle_id", vIds)),
    messages_sent: await q(supabase.from("chat_messages").select("conversation_id, kind, body, created_at").eq("sender_id", uid)),
    reviews: await q(supabase.from("reviews").select("workshop_id, rating, comment, created_at").eq("author_id", uid)),
    listings: await q(supabase.from("vehicle_listings").select("*").in("org_id", ownedOrgIds)),
    listing_favorites: await q(supabase.from("listing_favorites").select("listing_id, created_at").eq("user_id", uid)),
    listing_messages: await q(supabase.from("listing_messages").select("*").eq("sender_id", uid)),
    driver_license: await q(supabase.from("driver_licenses").select("*").eq("user_id", uid)),
    driver_periods: await q(supabase.from("vehicle_drivers").select("*").eq("user_id", uid)),
    odometer_devices: await q(supabase.from("telemetry_sources").select("id, vehicle_id, kind, created_at").in("vehicle_id", vIds)),
    assistant_consultations: await q(supabase.from("ai_consultations").select("*").eq("user_id", uid)),
    note: "Arquivos (fotos, notas fiscais, documentos) podem ser baixados individualmente no aplicativo.",
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="easycare-meus-dados.json"`, "Cache-Control": "no-store" },
  });
}
