import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { getContext } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { vehicleAccess } from "@/lib/telemetry/access";
import { getVehicleOr404 } from "@/lib/vehicles";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { ChecklistForm } from "@/components/vehicle/ChecklistForm";
import { ROLE_LABEL } from "@/lib/labels";
import { currentDriverVehicleIds } from "@/lib/fleet/drivers";
import { createChecklist } from "../../checklist-actions";
import { CHECK_RESULT_LABEL, CHECK_STATUS_LABEL, checklistFor, isCheckStatus, type CheckResult } from "@/lib/checklist";
import { formatDateTime, vehicleLabel } from "@/lib/format";
import { formatUsage } from "@/lib/usage";
import { vehicleName } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";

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

type Mine = { id: string; make_name: string; model_name: string; model_year: number | null; plate: string | null };
async function myVehicles(supabase: Awaited<ReturnType<typeof getContext>>["supabase"], orgId: string, userId: string): Promise<Mine[]> {
  const ids = [...await currentDriverVehicleIds(supabase, orgId, userId)];
  if (!ids.length) return [];
  return mustData(await supabase.from("vehicles").select("id, make_name, model_name, model_year, plate, hull_registration, vehicle_type").in("id", ids).is("archived_at", null).order("created_at").limit(4), "veículos do motorista") as Mine[];
}

export default async function ChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, id);
  const log = !v.archived_at && (await vehicleAccess(ctx.supabase, v.id)).log;
  // Papel na conta dona do veículo: a conta em uso pode ser outra.
  const role = ctx.memberships.find((m) => m.org_id === v.org_id)?.role;
  const unassigned = !log && !v.archived_at && role === "driver";
  const mine = unassigned ? await myVehicles(ctx.supabase, v.org_id, ctx.user.id) : [];
  const checklists = await ctx.supabase.from("vehicle_checklists")
    .select("id, performed_at, km, result, notes, items, profiles:created_by(full_name)")
    .eq("vehicle_id", v.id).order("performed_at", { ascending: false }).limit(20);
  const rows = mustData(checklists, "checklists") as unknown as Row[];

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/app/veiculos/${v.id}`} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-600 hover:text-ink"><ArrowLeft className="size-4" /> {vehicleLabel(v)}</Link>
      <PageHeader eyebrow="Antes de sair" title="Checklist pré-viagem"
        description="Uma volta rápida no veículo. Itens com atenção ou problema avisam os gestores da conta na hora." />

      {log ? (
        <ChecklistForm action={createChecklist.bind(null, v.id)} items={checklistFor(v.vehicle_type, v.fuel)} type={v.vehicle_type} currentKm={v.current_km} />
      ) : (
        <Card className="p-5 text-sm text-slate-600">
          {v.archived_at ? <p>Este veículo está arquivado. O histórico continua aqui, mas não dá para registrar um novo checklist.</p> : unassigned ? (
            <>
              <h2 className="text-base font-bold text-ink">Este veículo não está atribuído a você</h2>
              <p className="mt-1">Nesta conta, o motorista registra só nos veículos que estão com ele. {mine.length ? "Abra o checklist do seu veículo ou peça ao gestor para mudar a atribuição." : "Nenhum veículo está com você hoje: peça ao gestor da conta para fazer a atribuição."}</p>
              {mine.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{mine.map((m) => <LinkButton key={m.id} href={`/app/veiculos/${m.id}/checklist`} variant="secondary"><ClipboardCheck className="size-4" aria-hidden /> Checklist do <VehicleName name={vehicleName(m)} /></LinkButton>)}</div>}
            </>
          ) : <p>Seu papel nesta conta{role ? ` (${ROLE_LABEL[role]})` : ""} permite ver os checklists, mas não registrar. Se precisar registrar, peça ao titular ou a um administrador para mudar seu papel.</p>}
        </Card>
      )}

      <h2 className="mt-10 mb-3 text-lg font-bold">Últimos checklists</h2>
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
                    <div className="text-[13px] text-slate-500"><span className="num">{formatDateTime(r.performed_at)}</span>{r.km != null && <> · <span className="num">{formatUsage(r.km, v.vehicle_type)}</span></>} · {r.profiles?.full_name ?? "Membro da conta"}</div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${RESULT_CLS[r.result]}`}>{CHECK_RESULT_LABEL[r.result]}</span>
                  </div>
                  {issues.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-sm">
                      {issues.map((i) => (
                        <li key={i.key}><strong>{i.label}</strong> · {isCheckStatus(i.status) ? CHECK_STATUS_LABEL[i.status] : i.status}{i.note ? `: ${i.note}` : ""}</li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-slate-600"><span className="num">{items.filter((i) => i.status === "ok").length}</span> itens verificados, nenhum problema.</p>}
                  {r.notes && <p className="mt-2 text-[13px] text-slate-500">Obs.: {r.notes}</p>}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
