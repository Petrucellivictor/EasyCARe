import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { Card, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";
import { VEHICLE_TYPE_LABEL, WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { formatDate } from "@/lib/format";
import type { Workshop, WorkshopStatus } from "@/lib/types";
import { setWorkshopStatus } from "../actions";

export const metadata: Metadata = { title: "Oficinas" };
const FILTERS: WorkshopStatus[] = ["pending", "approved", "suspended"];

export default async function AdminWorkshops({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const current: WorkshopStatus = FILTERS.includes(status as WorkshopStatus) ? (status as WorkshopStatus) : "pending";
  const ctx = await requireStaff(["admin", "support"]);
  const { data } = await ctx.supabase.from("workshops").select("*").eq("status", current).order("created_at").limit(200);
  const list = (data ?? []) as Workshop[];
  return (
    <>
      <PageHeader title="Oficinas" description="Confira CNPJ e dados de contato antes de aprovar. Só oficinas aprovadas aparecem na busca e recebem agendamentos." />
      <nav className="mb-4 flex gap-2" aria-label="Filtrar por situação">
        {FILTERS.map((f) => <Link key={f} href={`/admin/oficinas?status=${f}`} aria-current={f === current ? "page" : undefined} className={buttonClass(f === current ? "primary" : "secondary")}>{WORKSHOP_STATUS_LABEL[f]}</Link>)}
      </nav>
      {list.length === 0 ? <EmptyState title="Nenhuma oficina nesta situação" /> : (
        <div className="space-y-3">
          {list.map((w) => (
            <Card key={w.id} className="flex flex-wrap items-start justify-between gap-4 p-5 text-sm">
              <div className="min-w-0">
                <h2 className="font-semibold">{w.name} {w.legal_name && <span className="font-normal text-slate-500">· {w.legal_name}</span>}</h2>
                <p className="num text-slate-600">CNPJ {w.cnpj ? w.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : "não informado"}</p>
                <p className="text-slate-600">{[w.street, w.number, w.district, w.city, w.state].filter(Boolean).join(", ")} · {w.phone ?? "sem telefone"} · {w.email ?? "sem e-mail"}</p>
                <p className="text-xs text-slate-500">Atende: {w.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t]).join(", ")} · cadastrada em {formatDate(w.created_at)}</p>
              </div>
              <form action={setWorkshopStatus} className="flex gap-2">
                <input type="hidden" name="id" value={w.id} />
                {current !== "approved" && <button name="status" value="approved" className={buttonClass("primary")}>Aprovar</button>}
                {current !== "suspended" && <button name="status" value="suspended" className={buttonClass("danger")}>Suspender</button>}
                {current === "suspended" && <button name="status" value="pending" className={buttonClass("secondary")}>Voltar para análise</button>}
              </form>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
