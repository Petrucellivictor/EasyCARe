import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Input, Select } from "@/components/ui/form";
import { PAYMENT_STATUS_LABEL, SUB_STATUS_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatDateTime, formatLastDay, plural } from "@/lib/format";
import { integrations } from "@/lib/env";
import { BillingAlerts } from "@/components/admin/BillingAlerts";
import { Refunds } from "@/components/admin/Refunds";
import { listRefunds } from "@/lib/payments/refunds";
import { changeOrgPlan } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Assinaturas" };
const PAGE = 50;
type SubStatus = keyof typeof SUB_STATUS_LABEL;
const STATUSES = Object.keys(SUB_STATUS_LABEL) as SubStatus[];
const KIND: Record<string, string> = { personal: "Pessoal", family: "Família", company: "Empresa" };
type Row = { org_id: string; org_name: string; kind: string; owner_email: string | null; plan_code: string | null; plan_name: string | null; sub_status: SubStatus | null;
  sub_id: string | null; gateway_subscription_id: string | null; current_period_end: string | null; vehicles: number; members: number; created_at: string; total: number };
const EVENT_LABEL: Record<string, string> = { created: "Criada", upgraded: "Mudou para um plano maior", downgraded: "Mudou para um plano menor", canceled: "Cancelada", renewed: "Renovada", payment_failed: "Pagamento falhou", changed: "Plano alterado",
  checkout_started: "Contratação iniciada", payment_reversed: "Pagamento estornado ou contestado: plano suspenso", amount_mismatch: "Valor pago menor que o contratado: conferir",
  activation_blocked: "Pago, mas a conta não cabe no plano: conferir", paid_after_cancel: "Pagamento em assinatura cancelada: devolver",
  cancel_scheduled: "Cancelada: vale até o fim do período pago", ended: "Período pago terminou: conta no Gratuito" };

export default async function AdminSubscriptions({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; p?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await requireStaff(["admin", "finance", "support"]);
  const role = ctx.profile?.platform_role;
  const canChange = role === "admin" || role === "finance" || role === "super_admin";
  const status = STATUSES.includes(sp.status as SubStatus) ? (sp.status as SubStatus) : null;
  const page = Math.max(1, Number(sp.p) || 1);
  const [{ data, error }, { data: plans }, pay, ev] = await Promise.all([
    ctx.supabase.rpc("admin_org_overview", { p_search: sp.q?.trim() || null, p_status: status, p_limit: PAGE, p_offset: (page - 1) * PAGE }),
    ctx.supabase.from("subscription_plans").select("code, name").eq("is_active", true).order("sort_order"),
    canChange ? ctx.supabase.from("payments").select("id, amount_cents, status, method, due_date, paid_at, invoice_url, created_at, organizations(name)").order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    canChange ? ctx.supabase.from("subscription_events").select("id, event, created_at, metadata, organizations(name), from_plan:subscription_plans!subscription_events_from_plan_id_fkey(name), to_plan:subscription_plans!subscription_events_to_plan_id_fkey(name)").order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
  ]);
  const rows = (data ?? []) as Row[];
  const [ending, refunds] = await Promise.all([
    rows.length ? ctx.supabase.from("subscriptions").select("id").in("id", rows.flatMap((r) => r.sub_id ?? [])).eq("cancel_at_period_end", true) : Promise.resolve({ data: [] }),
    canChange ? listRefunds(ctx.supabase) : Promise.resolve([]),
  ]);
  const canceled = new Set(((ending.data ?? []) as { id: string }[]).map((s) => s.id));
  const total = rows[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const planList = (plans ?? []) as { code: string; name: string }[];
  const payments = (pay.data ?? []) as unknown as { id: string; amount_cents: number; status: string; method: string | null; due_date: string | null; paid_at: string | null; invoice_url: string | null; created_at: string; organizations: { name: string } | null }[];
  const events = (ev.data ?? []) as unknown as { id: number; event: string; created_at: string; organizations: { name: string } | null; from_plan: { name: string } | null; to_plan: { name: string } | null }[];
  const qs = (n: number) => `/admin/assinaturas?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(status ? { status } : {}), p: String(n) })}`;

  return (
    <>
      <PageHeader title="Contas e assinaturas" description="Plano, uso e situação de cada conta. Mudanças de plano só são aceitas se a conta couber nos limites de veículos e de pessoas do novo plano." />
      {!integrations.payments && <div className="mb-5"><Notice tone="warn">Cobrança automática (Asaas) desligada até configurar as credenciais. Pagamentos só aparecem depois que ela estiver ligada.</Notice></div>}
      {canChange && <BillingAlerts supabase={ctx.supabase} />}
      {canChange && <Refunds rows={refunds} canRefund={role === "finance" || role === "super_admin"} enabled={integrations.payments} />}
      <form className="mb-5 flex flex-wrap items-end gap-3" role="search">
        <div className="min-w-56 flex-1"><label htmlFor="q" className="mb-1.5 block text-sm font-semibold">Conta ou e-mail do titular</label><Input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Buscar" /></div>
        <div className="w-52"><label htmlFor="status" className="mb-1.5 block text-sm font-semibold">Situação</label>
          <Select id="status" name="status" defaultValue={status ?? ""}><option value="">Todas</option>{STATUSES.map((s) => <option key={s} value={s}>{SUB_STATUS_LABEL[s]}</option>)}</Select></div>
        <button className={buttonClass("secondary", "min-h-12")}>Filtrar</button>
      </form>
      {error && <Notice tone="error">Não foi possível carregar as contas.</Notice>}
      {error ? null : rows.length === 0 ? <EmptyState title="Nenhuma conta encontrada" /> : (
        <Card className="overflow-hidden">
          <div className="md:overflow-x-auto">
            <table className="w-full text-[15px] max-md:block md:min-w-[920px]">
              <thead className="max-md:hidden text-left text-sm text-slate-600"><tr className="border-b border-slate-200">
                <th scope="col" className="px-4 py-3 font-medium">Conta</th><th scope="col" className="px-4 py-3 font-medium">Plano</th><th scope="col" className="px-4 py-3 font-medium">Situação</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Veículos</th><th scope="col" className="px-4 py-3 text-right font-medium">Pessoas</th><th scope="col" className="px-4 py-3 font-medium">{canChange ? "Mudar plano" : "Período até"}</th>
              </tr></thead>
              <tbody className="max-md:block divide-y divide-slate-200">
                {rows.map((o) => (
                  <tr key={o.org_id} className="align-top max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-3 max-md:p-4 transition-colors hover:bg-slate-50">
                    <td className="md:px-4 md:py-3 max-md:col-span-2"><div className="font-semibold">{o.org_name}</div><div className="break-words text-slate-600">{KIND[o.kind] ?? o.kind} · {o.owner_email ?? "sem titular"}</div><div className="text-[13px] text-slate-600">desde {formatDate(o.created_at)}</div></td>
                    <td className="md:px-4 md:py-3"><span className="block text-[13px] text-slate-600 md:hidden">Plano</span>{o.plan_name ?? "Gratuito"}{o.gateway_subscription_id && <div className="num text-[13px] break-all text-slate-600">{o.gateway_subscription_id}</div>}</td>
                    <td className="md:px-4 md:py-3"><span className="block text-[13px] text-slate-600 md:hidden">Situação</span>{o.sub_id && canceled.has(o.sub_id) ? <>Cancelada<div className="text-[13px] text-slate-600">vale até <span className="num">{formatLastDay(o.current_period_end)}</span></div></>
                      : <>{o.sub_status ? SUB_STATUS_LABEL[o.sub_status] : "Sem assinatura"}{o.current_period_end && <div className="text-[13px] text-slate-600">até {formatDate(o.current_period_end)}</div>}</>}</td>
                    <td className="md:px-4 md:py-3 md:text-right"><span className="block text-[13px] text-slate-600 md:hidden">Veículos</span><span className="num">{o.vehicles}</span></td>
                    <td className="md:px-4 md:py-3 md:text-right"><span className="block text-[13px] text-slate-600 md:hidden">Pessoas</span><span className="num">{o.members}</span></td>
                    <td className="md:px-4 md:py-3 max-md:col-span-2">
                      <span className="block text-[13px] text-slate-600 md:hidden">{canChange ? "Mudar plano" : "Período até"}</span>
                      {canChange ? (
                        <ActionForm action={changeOrgPlan} submitLabel="Aplicar" variant="secondary" className="flex flex-wrap items-start gap-2 space-y-0" submitClassName="shrink-0">
                          <input type="hidden" name="org" value={o.org_id} />
                          <Select name="plan" defaultValue={o.plan_code ?? "free"} aria-label={`Plano de ${o.org_name}`} className="w-44">{planList.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</Select>
                          {o.gateway_subscription_id && <p className="basis-full text-[13px] text-slate-600">Conta com cobrança no Asaas. Mudar o plano aqui cancela essa cobrança.</p>}
                          {o.sub_id && canceled.has(o.sub_id) && <p className="basis-full text-[13px] text-slate-600">Assinatura cancelada pelo titular, com período pago em uso. Mudar o plano aqui vale na hora e encerra esse período.</p>}
                        </ActionForm>
                      ) : <span className="text-slate-600">{o.current_period_end ? formatDate(o.current_period_end) : "Sem período"}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <span><span className="num">{total}</span> {plural(total, "conta", "contas")}</span>
            <span className="flex items-center gap-2">{page > 1 && <Link href={qs(page - 1)} className={buttonClass("ghost")}>Anterior</Link>}<span className="num">{page}/{pages}</span>{page < pages && <Link href={qs(page + 1)} className={buttonClass("ghost")}>Próxima</Link>}</span>
          </div>
        </Card>
      )}

      {canChange && (
        <div className="mt-8 grid items-start gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-3 text-[22px] font-bold">Pagamentos recentes</h2>
            {payments.length === 0 ? <p className="text-sm text-slate-600">Nenhum pagamento registrado.</p> : (
              <ul className="divide-y divide-slate-200 text-[15px]">{payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0"><span className="block truncate font-medium">{p.organizations?.name ?? "Conta"}</span><span className="text-[13px] text-slate-600">{PAYMENT_STATUS_LABEL[p.status] ?? p.status}{p.method ? ` · ${p.method}` : ""} · {p.paid_at ? `pago ${formatDate(p.paid_at)}` : p.due_date ? `vence ${formatDate(p.due_date)}` : formatDate(p.created_at)}</span></span>
                  <span className="num font-semibold">{formatBRL(p.amount_cents)}</span>
                </li>))}</ul>
            )}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 text-[22px] font-bold">Histórico de assinaturas</h2>
            {events.length === 0 ? <p className="text-sm text-slate-600">Nenhum evento registrado.</p> : (
              <ul className="divide-y divide-slate-200 text-[15px]">{events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0"><span className="block truncate font-medium">{e.organizations?.name ?? "Conta"}</span><span className="text-[13px] text-slate-600">{EVENT_LABEL[e.event] ?? e.event}{e.from_plan || e.to_plan ? ` · ${e.from_plan?.name ?? "sem plano"} → ${e.to_plan?.name ?? "sem plano"}` : ""}</span></span>
                  <span className="num text-[13px] text-slate-600">{formatDateTime(e.created_at)}</span>
                </li>))}</ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
