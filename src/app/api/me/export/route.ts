import type { NextRequest } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { isMissingObject } from "@/lib/db-result";
import { exportFailed, fileResponse } from "@/lib/export-response";
import { chunks, fetchAll } from "@/lib/paginate";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

/**
 * LGPD, portabilidade e acesso: exporta os dados do titular em JSON (somente o que o RLS permite ver).
 * Lê todas as páginas de cada tabela. Se uma leitura falhar, não entrega arquivo incompleto.
 */
export async function GET(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  const supabase = await createClient();

  /** Tabela inteira filtrada por uma coluna; `order` é a chave única que mantém as páginas estáveis. */
  const all = async (table: string, columns: string, column: string, values: string[], order = "id"): Promise<Row[]> => {
    const parts: Row[] = [];
    for (const ids of chunks(values)) {
      parts.push(...await fetchAll<Row>((from, to) => supabase.from(table).select(columns, { count: "exact" }).in(column, ids).order(order).range(from, to).returns<Row[]>()));
    }
    return parts;
  };

  /** Banco que ainda não tem a tabela não tem pedido nenhum. Qualquer outro erro interrompe a exportação. */
  const vehicleClaims = () => fetchAll<Row>(async (from, to) => {
    const r = await supabase.from("walk_in_claims").select("id, status, created_at, decided_at", { count: "exact" }).eq("user_id", user.id).order("id").range(from, to).returns<Row[]>();
    return isMissingObject(r.error) ? { data: [], error: null, count: 0 } : r;
  });

  /** O que as oficinas registraram de pagamento, como o titular vê na OS. */
  const orderPayments = async (vehicleIds: string[]) => {
    const parts: Row[] = [];
    for (const ids of chunks(vehicleIds)) {
      parts.push(...await fetchAll<Row>(async (from, to) => {
        const r = await supabase.rpc("my_payments_export", { p_vehicles: ids }, { count: "exact" }).order("service_order_id").range(from, to);
        return isMissingObject(r.error) ? { data: [], error: null, count: 0 } : { ...r, data: r.data as Row[] | null };
      }));
    }
    return parts;
  };

  try {
    const me = [user.id];
    const memberships = await all("organization_members", "org_id, role, organizations(*)", "user_id", me, "org_id");
    const orgs = memberships.filter((o) => o.role === "owner").map((o) => String(o.org_id));
    const vehicles = await all("vehicles", "*", "org_id", orgs);
    const v = vehicles.map((x) => String(x.id));
    const [profile, prefs] = await Promise.all([all("profiles", "*", "id", me), all("notification_preferences", "*", "user_id", me, "user_id")]);
    const payload = {
      exported_at: new Date().toISOString(),
      account: { id: user.id, email: user.email, created_at: user.created_at },
      profile: profile[0] ?? null,
      organizations: memberships,
      vehicles,
      odometer_readings: await all("vehicle_odometer_readings", "*", "vehicle_id", v),
      specifications: await all("vehicle_specifications", "*", "vehicle_id", v),
      maintenance_records: await all("maintenance_records", "*, maintenance_record_items(*), maintenance_record_parts(*), maintenance_attachments(file_name, doc_type, created_at)", "vehicle_id", v),
      maintenance_intervals_defined_by_you: await all("maintenance_intervals", "*", "vehicle_id", v),
      documents: await all("vehicle_documents", "title, doc_type, mime_type, size_bytes, expires_at, created_at", "vehicle_id", v),
      notifications: await all("notifications", "*", "user_id", me),
      notification_preferences: prefs[0] ?? null,
      consents: await all("consents", "*", "user_id", me),
      data_subject_requests: await all("data_subject_requests", "*", "user_id", me),
      fuel_logs: await all("fuel_logs", "*", "vehicle_id", v),
      deadlines: await all("vehicle_deadlines", "*", "vehicle_id", v),
      pre_trip_checklists: await all("vehicle_checklists", "*", "vehicle_id", v),
      appointments: await all("appointments", "*", "org_id", orgs),
      service_orders: await all("service_orders", "*, service_order_items(*), quote_approvals(*), service_order_files(kind, name, note, created_at)", "vehicle_id", v),
      service_order_payments: await orderPayments(v),
      warranties: await all("warranties", "*", "vehicle_id", v),
      messages_sent: await all("chat_messages", "conversation_id, kind, body, created_at", "sender_id", me),
      reviews: await all("reviews", "workshop_id, rating, comment, created_at", "author_id", me),
      vehicle_claims: await vehicleClaims(),
      listings: await all("vehicle_listings", "*", "org_id", orgs),
      listing_favorites: await all("listing_favorites", "listing_id, created_at", "user_id", me, "listing_id"),
      listing_messages: await all("listing_messages", "*", "sender_id", me),
      driver_license: await all("driver_licenses", "*", "user_id", me, "org_id"),
      driver_periods: await all("vehicle_drivers", "*", "user_id", me),
      odometer_devices: await all("telemetry_sources", "id, vehicle_id, kind, created_at", "vehicle_id", v),
      assistant_consultations: await all("ai_consultations", "*", "user_id", me),
      payments: await all("payments", "amount_cents, status, method, due_date, paid_at, invoice_url, created_at", "org_id", orgs),
      note: "Arquivos (fotos, notas fiscais, documentos) podem ser baixados individualmente no aplicativo.",
    };
    return fileResponse(JSON.stringify(payload, null, 2), "application/json; charset=utf-8", "easycare-meus-dados.json");
  } catch (e) {
    console.error("[easycare] exportação de dados falhou:", e instanceof Error ? e.message : e);
    return exportFailed(request, "/app/configuracoes");
  }
}
