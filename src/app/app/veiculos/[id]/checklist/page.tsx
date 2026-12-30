import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { getContext } from "@/lib/auth";
import { vehicleAccess } from "@/lib/telemetry/access";
import { getVehicleOr404 } from "@/lib/vehicles";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { ChecklistForm } from "@/components/vehicle/ChecklistForm";
import { createChecklist } from "../../checklist-actions";
import { CHECK_RESULT_LABEL, CHECK_STATUS_LABEL, checklistFor, isCheckStatus, type CheckResult } from "@/lib/checklist";
import { formatDateTime, formatKm, vehicleLabel } from "@/lib/format";

export const metadata: Metadata = { title: "Checklist pré-viagem" };

interface Row {
  id: string; performed_at: string; km: number | null; result: CheckResult; notes: string | null;
  items: unknown; profiles: { full_name: string | null } | null;
}
interface Item { key: string; label: string; status: string; note?: string }
const isItem = (x: unknown): x is Item =>
  typeof x === "object" && x !== null && typeof (x as Item).label === "string" && typeof (x as Item).status === "string";

const RESULT_CLS: Record<CheckResult, string> = {
  ok: "bg-status-ok/12 text-status-ok-ink",
  attention: "bg-status-soon/15 text-status-soon-ink",
  blocked: "bg-status-overdue/12 text-status-overdue-ink",
};

export default async function ChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, id);
  const log = !v.archived_at && (await vehicleAccess(ctx.supabase, v.id)).log;
  const { data } = await ctx.supabase.from("vehicle_checklists")
    .select("id, performed_at, km, result, notes, items, profiles:created_by(full_name)")
    .eq("vehicle_id", v.id).order("performed_at", { ascending: false }).limit(20);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/app/veiculos/${v.id}`} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-600 hover:text-ink"><ArrowLeft className="size-4" /> {vehicleLabel(v)}</Link>
      <PageHeader eyebrow="Antes de sair" title="Checklist pré-viagem"
        description="Uma volta rápida no veículo. Itens com atenção ou problema avisam os gestores da conta na hora." />

      {log ? (
        <ChecklistForm action={createChecklist.bind(null, v.id)} items={checklistFor(v.vehicle_type)} currentKm={v.current_km} />
      ) : (
        <Card className="p-5 text-sm text-slate-600">Seu papel nesta conta permite ver os checklists, mas não registrar.</Card>
      )}

      <h2 className="mt-10 mb-3 text-lg font-extrabold">Últimos checklists</h2>
      {rows.length === 0 ? (
        <EmptyState icon={<ClipboardCheck className="size-6" />} title="Nenhum checklist ainda" description="O primeiro aparece aqui assim que for salvo." />
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const items = Array.isArray(r.items) ? r.items.filter(isItem) : [];
            const issues = items.filter((i) => i.status === "fail" || i.status === "attention");
            return (
              <li key={r.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-500"><span className="num">{formatDateTime(r.performed_at)}</span>{r.km != null && <> · <span className="num">{formatKm(r.km)}</span></>} · {r.profiles?.full_name ?? "Membro da conta"}</div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${RESULT_CLS[r.result]}`}>{CHECK_RESULT_LABEL[r.result]}</span>
                  </div>
                  {issues.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-sm">
                      {issues.map((i) => (
                        <li key={i.key}><strong>{i.label}</strong> · {isCheckStatus(i.status) ? CHECK_STATUS_LABEL[i.status] : i.status}{i.note ? `: ${i.note}` : ""}</li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-slate-600"><span className="num">{items.filter((i) => i.status === "ok").length}</span> itens verificados, nenhum problema.</p>}
                  {r.notes && <p className="mt-2 text-xs text-slate-500">Obs.: {r.notes}</p>}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
