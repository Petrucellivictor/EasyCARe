import { CalendarClock, CheckCircle2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/maintenance/status";
import { STATUS_STYLE } from "@/lib/labels";
import { deadlineStatus, DEADLINE_KIND_LABEL, type DeadlineKind } from "@/lib/deadlines";
import type { VehicleType } from "@/lib/types";
import { formatDate, relativeDays, todayIso } from "@/lib/format";
import { cancelDeadline, completeDeadline, createDeadline, rescheduleDeadline } from "@/app/app/veiculos/prazos-actions";
import { DeadlineActions, DeadlineForm } from "@/app/app/veiculos/[id]/forms";

export interface DeadlineRow {
  id: string; kind: DeadlineKind; title: string; due_on: string; notes: string | null; document_id: string | null;
  completed_at: string | null; canceled_at: string | null; cancel_reason: string | null; renews_id: string | null;
}

/** Aba "Prazos" do veículo: abertos por urgência, formulário e histórico (nada é apagado). */
export function DeadlinesPanel({ vehicleId, type, deadlines, documents, manage }: {
  type: VehicleType;
  vehicleId: string; deadlines: DeadlineRow[]; documents: { id: string; title: string }[]; manage: boolean;
}) {
  const today = todayIso();
  const open = deadlines.filter((d) => !d.completed_at && !d.canceled_at).sort((a, b) => a.due_on.localeCompare(b.due_on));
  const closed = deadlines.filter((d) => d.completed_at || d.canceled_at).sort((a, b) => b.due_on.localeCompare(a.due_on));
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-6">
        <Card className="p-5">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Prazos e vencimentos</h2>
            <span className="text-sm text-slate-500">{open.length} {open.length === 1 ? "aberto" : "abertos"}</span>
          </div>
          <p className="mb-4 text-sm text-slate-500">Licenciamento, IPVA, seguro, inspeção e outros. Você recebe aviso 30, 15, 7 e 1 dia antes, no dia e a cada 7 dias se vencer.</p>
          {open.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-slate-300 p-6 text-center">
              <CalendarClock className="mx-auto size-6 text-slate-400" aria-hidden />
              <p className="mt-2 font-semibold">Nenhum prazo cadastrado</p>
              <p className="text-sm text-slate-500">{manage ? "Cadastre a data do licenciamento ou do seguro para não ser pego de surpresa." : "Quem gerencia a conta pode cadastrar os prazos deste veículo."}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {open.map((d) => {
                const { status, days } = deadlineStatus(d.due_on, today);
                return (
                  <li key={d.id} className="rounded-[10px] border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start gap-3">
                      <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${STATUS_STYLE[status].dot}`} />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold">{d.title}</div>
                        <div className="text-sm text-slate-500">{DEADLINE_KIND_LABEL[d.kind]} · vence <span className="num">{formatDate(d.due_on)}</span> ({relativeDays(days)})</div>
                        {d.notes && <p className="mt-1 text-sm text-slate-600">{d.notes}</p>}
                      </div>
                      <StatusBadge status={status} />
                    </div>
                    {manage && (
                      <div className="mt-3 pl-5">
                        <DeadlineActions dueOn={d.due_on}
                          complete={completeDeadline.bind(null, vehicleId, d.id)}
                          reschedule={rescheduleDeadline.bind(null, vehicleId, d.id)}
                          cancel={cancelDeadline.bind(null, vehicleId, d.id)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        {closed.length > 0 && (
          <Card className="p-5">
            <details>
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-bold">Histórico de prazos <span className="text-sm font-normal text-slate-500">{closed.length}</span></summary>
              <ul className="mt-2 divide-y divide-slate-200">
                {closed.map((d) => (
                  <li key={d.id} className="flex items-start gap-3 py-3 text-sm">
                    {d.completed_at ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-ok-ink" role="img" aria-label="Concluído" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-slate-500" role="img" aria-label="Cancelado" />}
                    <div className="min-w-0">
                      <div className="font-semibold">{d.title} <span className="num font-normal text-slate-500">· {formatDate(d.due_on)}</span></div>
                      <div className="text-slate-500">{d.completed_at ? `Concluído em ${formatDate(d.completed_at)}` : `Cancelado: ${d.cancel_reason}`}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          </Card>
        )}
      </div>
      {manage && (
        <Card className="h-fit p-5">
          <h2 className="mb-3 text-lg font-bold">Novo prazo</h2>
          <DeadlineForm type={type} action={createDeadline.bind(null, vehicleId)} documents={documents} />
        </Card>
      )}
    </div>
  );
}
