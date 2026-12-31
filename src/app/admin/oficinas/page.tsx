import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { ChevronDown } from "lucide-react";
import { mustData } from "@/lib/db-result";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Textarea } from "@/components/ui/form";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { VEHICLE_TYPE_LABEL, WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { formatDate, plural } from "@/lib/format";
import type { Workshop, WorkshopStatus } from "@/lib/types";
import { setWorkshopStatus } from "../actions";

export const metadata: Metadata = { title: "Oficinas" };
const FILTERS: WorkshopStatus[] = ["pending", "approved", "suspended"];

const DONE: Record<string, string> = {
  approved: "Oficina aprovada e avisada.", pending: "Oficina de volta à análise e avisada.", suspended: "Oficina suspensa e avisada.",
  igual: "A oficina já estava nesta situação. Nada mudou.",
};

export default async function AdminWorkshops({ searchParams }: { searchParams: Promise<{ status?: string; feito?: string; avisados?: string }> }) {
  const { status, feito, avisados } = await searchParams;
  const current: WorkshopStatus = FILTERS.includes(status as WorkshopStatus) ? (status as WorkshopStatus) : "pending";
  const ctx = await requireStaff(["admin", "support"]);
  // Análise: a mais antiga primeiro. Nas outras listas, a que mudou por último.
  const list = mustData(await ctx.supabase.from("workshops").select("*").eq("status", current).order(current === "pending" ? "created_at" : "updated_at", { ascending: current === "pending" }).limit(200), "oficinas") as Workshop[];
  const told = Math.max(0, Math.trunc(Number(avisados)) || 0);
  return (
    <>
      <PageHeader title="Oficinas" description="Confira CNPJ e dados de contato antes de aprovar. Só oficinas aprovadas aparecem na busca e recebem agendamentos." />
      {feito && Object.hasOwn(DONE, feito) && <div className="mb-4"><Notice tone={feito === "igual" ? "info" : "success"}>{DONE[feito]}{feito === "suspended" && (told ? <> <span className="num">{told}</span> {plural(told, "pessoa de conta cliente foi avisada", "pessoas de contas clientes foram avisadas")}.</> : " Nenhum cliente tinha horário futuro ou OS aberta.")}</Notice></div>}
      <nav className="mb-4 flex gap-2" aria-label="Filtrar por situação">
        {FILTERS.map((f) => <Link key={f} href={`/admin/oficinas?status=${f}`} aria-current={f === current ? "page" : undefined} className={buttonClass(f === current ? "primary" : "secondary")}>{WORKSHOP_STATUS_LABEL[f]}</Link>)}
      </nav>
      {list.length === 0 ? <EmptyState title="Nenhuma oficina nesta situação" /> : (
        <div className="space-y-3">
          {list.map((w) => (
            <Card key={w.id} className="flex flex-wrap items-start justify-between gap-4 p-5 text-sm">
              <div className="min-w-0">
                <h2 className="font-bold">{w.name} {w.legal_name && <span className="font-normal text-slate-500">· {w.legal_name}</span>}</h2>
                <p className="num text-slate-600">CNPJ {w.cnpj ? w.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : "não informado"}</p>
                <p className="text-slate-600">{[w.street, w.number, w.district, w.city, w.state].filter(Boolean).join(", ")} · {w.phone ?? "sem telefone"} · {w.email ?? "sem e-mail"}</p>
                <p className="text-xs text-slate-500">Atende: {w.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t]).join(", ")} · cadastrada em {formatDate(w.created_at)}</p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:w-80">
                {current !== "approved" && <Move id={w.id} from={current} to="approved" label={current === "suspended" ? "Reativar" : "Aprovar"} variant="primary" />}
                {current === "suspended" && <Move id={w.id} from={current} to="pending" label="Voltar para análise" variant="secondary" />}
                {current !== "suspended" && (
                  <details className="group">
                    <summary className={buttonClass("danger", "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>Suspender <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></summary>
                    <ActionForm action={setWorkshopStatus} submitLabel="Confirmar suspensão" pendingText="Suspendendo…" variant="danger" className="mt-3 rounded-[16px] bg-slate-50 p-4" submitClassName="w-full">
                      <input type="hidden" name="id" value={w.id} /><input type="hidden" name="from" value={current} /><input type="hidden" name="status" value="suspended" />
                      <Field label="Motivo" name="reason" htmlFor={`reason-${w.id}`} hint="Fica só na auditoria. A oficina e os clientes não recebem este texto." required><Textarea id={`reason-${w.id}`} name="reason" required minLength={5} maxLength={500} /></Field>
                      <label className="flex min-h-11 items-start gap-3 text-slate-700"><input type="checkbox" name="confirm" className="mt-0.5 size-5 shrink-0" /><span>Confirmo: a oficina sai da busca. Ela e os clientes com horário futuro ou OS aberta são avisados. Nenhum horário é cancelado.</span></label>
                    </ActionForm>
                  </details>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function Move({ id, from, to, label, variant }: { id: string; from: WorkshopStatus; to: WorkshopStatus; label: string; variant: "primary" | "secondary" }) {
  return (
    <ActionForm action={setWorkshopStatus} submitLabel={label} variant={variant} submitClassName="w-full">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="status" value={to} />
    </ActionForm>
  );
}
