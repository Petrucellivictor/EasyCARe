import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const esc = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // evita injeção de fórmulas em planilhas
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  let q = supabase.from("maintenance_records")
    .select("performed_at, km, title, performer_type, provider_name, labor_cost_cents, parts_cost_cents, total_cost_cents, voided_at, void_reason, vehicles(make_name, model_name, plate), maintenance_record_items(maintenance_catalog(name))")
    .order("performed_at", { ascending: false }).limit(5000);
  const veiculo = sp.get("veiculo");
  if (veiculo) q = q.eq("vehicle_id", veiculo);
  const de = sp.get("de"); if (de && /^\d{4}-\d{2}-\d{2}$/.test(de)) q = q.gte("performed_at", de);
  const ate = sp.get("ate"); if (ate && /^\d{4}-\d{2}-\d{2}$/.test(ate)) q = q.lte("performed_at", ate);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: "Falha ao gerar relatório" }, { status: 500 });
  type R = { performed_at: string; km: number; title: string; performer_type: string; provider_name: string | null; labor_cost_cents: number; parts_cost_cents: number; total_cost_cents: number; voided_at: string | null; void_reason: string | null; vehicles: { make_name: string; model_name: string; plate: string | null }; maintenance_record_items: { maintenance_catalog: { name: string } }[] };
  const header = ["Data", "Veículo", "Placa", "Km", "Serviço", "Itens", "Responsável", "Prestador", "Mão de obra (R$)", "Peças (R$)", "Total (R$)", "Anulado em", "Motivo anulação"];
  const lines = ((data ?? []) as unknown as R[]).map((r) => [
    r.performed_at, `${r.vehicles.make_name} ${r.vehicles.model_name}`, r.vehicles.plate, r.km, r.title,
    r.maintenance_record_items.map((i) => i.maintenance_catalog.name).join("; "), r.performer_type, r.provider_name,
    (r.labor_cost_cents / 100).toFixed(2).replace(".", ","), (r.parts_cost_cents / 100).toFixed(2).replace(".", ","), (r.total_cost_cents / 100).toFixed(2).replace(".", ","),
    r.voided_at?.slice(0, 10), r.void_reason,
  ].map(esc).join(";"));
  const csv = "﻿" + [header.map(esc).join(";"), ...lines].join("\r\n");
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="easycare-historico.csv"`, "Cache-Control": "no-store" } });
}
