import { ScrollNav } from "@/components/ui/ScrollNav";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { createAdminClient } from "@/lib/supabase/admin";
import { integrations } from "@/lib/env";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { Select, Textarea } from "@/components/ui/form";
import { DSR_KIND_LABEL, DSR_STATUS_LABEL, REPORT_STATUS_LABEL } from "@/lib/labels";
import { REPORT_KIND_LABEL, type ListingStatus, type ReportKind } from "@/lib/listings";
import { ListingStatusChip } from "@/components/listing/ListingStatusChip";
import { RemoveListingForm } from "@/components/listing/RemoveListingForm";
import { formatDateTime, nowMs, plural } from "@/lib/format";
import { answerDataRequest, handleListingReport, markRequesterContacted, setReviewHidden } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Moderação" };
type Tab = "avaliacoes" | "denuncias" | "lgpd";
const PAGE = 25;

export default async function AdminModeration({ searchParams }: { searchParams: Promise<{ aba?: string; todas?: string; pagina?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await requireStaff(["moderator", "support", "admin"]);
  const role = ctx.profile?.platform_role;
  const canModerate = role === "moderator" || role === "admin" || role === "super_admin";
  const canLgpd = role === "support" || role === "admin" || role === "super_admin";
  const tabs = ([["avaliacoes", "Avaliações", canModerate], ["denuncias", "Denúncias de anúncios", canModerate], ["lgpd", "Pedidos LGPD", canLgpd]] as const).filter((t) => t[2]);
  const tab: Tab = (tabs.find((t) => t[0] === sp.aba)?.[0] ?? tabs[0][0]) as Tab;
  const all = sp.todas === "1";

  return (
    <>
      <PageHeader title="Moderação" description="Avaliações de oficinas, denúncias de anúncios e solicitações de titulares de dados (LGPD). Cada ação registra quem fez e quando." />
      <ScrollNav label="Seções da moderação" activeKey={tab} className="mb-6">
        <ul className="flex min-w-max gap-1 rounded-[14px] bg-slate-100 p-1">
          {tabs.map(([id, label]) => (
            <li key={id}><Link href={`/admin/moderacao?aba=${id}`} aria-current={tab === id ? "page" : undefined}
              className={`inline-flex min-h-10 items-center rounded-[10px] px-3.5 text-sm font-medium transition-colors ${tab === id ? "bg-panel text-ink shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-ink"}`}>{label}</Link></li>
          ))}
        </ul>
      </ScrollNav>
      {tab === "avaliacoes" && <Reviews ctx={ctx} />}
      {tab === "denuncias" && <Reports ctx={ctx} all={all} />}
      {tab === "lgpd" && <DataRequests ctx={ctx} all={all} wanted={Math.max(1, Math.trunc(Number(sp.pagina)) || 1)} />}
    </>
  );
}

type Ctx = Awaited<ReturnType<typeof requireStaff>>;

async function Reviews({ ctx }: { ctx: Ctx }) {
  const data = mustData(await ctx.supabase.from("reviews").select("id, rating, comment, is_hidden, created_at, workshops(name)").order("created_at", { ascending: false }).limit(100), "avaliações");
  const list = data as unknown as { id: string; rating: number; comment: string | null; is_hidden: boolean; created_at: string; workshops: { name: string } | null }[];
  if (list.length === 0) return <EmptyState title="Nenhuma avaliação ainda" description="Avaliações aparecem aqui depois que clientes avaliam OS entregues." />;
  return (
    <div className="stagger space-y-3">
      {list.map((r) => (
        <Card key={r.id} className={`flex flex-wrap items-start justify-between gap-4 p-5 ${r.is_hidden ? "opacity-70" : ""}`}>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{r.workshops?.name ?? "Oficina"}</span>
              <span className="inline-flex items-center gap-0.5 text-status-soon-ink" role="img" aria-label={`Nota ${r.rating} de 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} className={`size-4 ${i < r.rating ? "fill-current" : "opacity-30"}`} aria-hidden />)}</span>
              {r.is_hidden && <span className="rounded-md bg-slate-100 px-1.5 text-xs text-slate-600">Oculta</span>}</div>
            <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700">{r.comment || <span className="text-slate-500">Sem comentário.</span>}</p>
            <p className="mt-1 text-xs text-slate-500">{formatDateTime(r.created_at)}</p>
          </div>
          {/* Ocultar e voltar a exibir se desfazem no mesmo botão: um toque, com o erro na tela. */}
          <ActionForm action={setReviewHidden} submitLabel={r.is_hidden ? "Voltar a exibir" : "Ocultar"} variant={r.is_hidden ? "secondary" : "danger"}>
            <input type="hidden" name="id" value={r.id} /><input type="hidden" name="hidden" value={r.is_hidden ? "0" : "1"} /></ActionForm>
        </Card>
      ))}
    </div>
  );
}

async function Reports({ ctx, all }: { ctx: Ctx; all: boolean }) {
  let q = ctx.supabase.from("listing_reports").select("id, kind, reason, status, created_at, handled_at, vehicle_listings(id, title, status)").order("created_at", { ascending: false }).limit(100);
  if (!all) q = q.eq("status", "open");
  const data = mustData(await q, "denúncias");
  const list = data as unknown as { id: string; kind: ReportKind; reason: string; status: keyof typeof REPORT_STATUS_LABEL; created_at: string; handled_at: string | null; vehicle_listings: { id: string; title: string; status: ListingStatus } | null }[];
  return (
    <>
      <Filter href="/admin/moderacao?aba=denuncias" all={all} />
      {list.length === 0 ? <EmptyState title={all ? "Nenhuma denúncia registrada" : "Nenhuma denúncia aberta"} description="Denúncias feitas nos anúncios dos classificados aparecem aqui." /> : (
        <div className="stagger space-y-3">{list.map((r) => {
          const l = r.vehicle_listings;
          const active = l !== null && l.status !== "sold" && l.status !== "removed";
          return (
            <Card key={r.id} className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{l ? <Link href={`/app/classificados/${l.id}`} target="_blank" className="hover:underline">{l.title}</Link> : "Anúncio excluído"}</span>{l && <ListingStatusChip status={l.status} />}</div>
                <p className="mt-2 text-sm font-semibold text-status-overdue-ink">{REPORT_KIND_LABEL[r.kind]}</p>
                {r.reason && <p className="mt-1 text-sm break-words whitespace-pre-line text-slate-700">{r.reason}</p>}
                <p className="mt-1.5 text-xs text-slate-500">{formatDateTime(r.created_at)} · {REPORT_STATUS_LABEL[r.status]}{r.handled_at ? ` em ${formatDateTime(r.handled_at)}` : ""}</p>
              </div>
              <div className="space-y-3">
                {r.status === "open" && l && active && (
                  <details className="group">
                    <summary className={buttonClass("danger", "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>Procedente: remover anúncio <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></summary>
                    <div className="mt-3 rounded-[16px] bg-slate-50 p-4"><RemoveListingForm id={l.id} label="Confirmar remoção" />
                      <p className="mt-3 text-xs text-slate-500">As outras denúncias abertas deste anúncio também são encerradas como procedentes.</p></div>
                  </details>
                )}
                {r.status === "open" ? (
                  <div className="flex flex-wrap items-start gap-2 *:flex-1 has-[form]:flex-col">
                    <ConfirmForm action={handleListingReport} fields={{ id: r.id, status: "actioned" }} variant="secondary" label={active ? "Procedente, sem remover" : "Procedente"}
                      question={active ? "Encerrar como procedente e manter o anúncio no ar?" : "Encerrar esta denúncia como procedente?"} confirm="Encerrar como procedente" />
                    <ConfirmForm action={handleListingReport} fields={{ id: r.id, status: "dismissed" }} label="Descartar" question="Descartar esta denúncia? O anúncio continua como está." confirm="Descartar denúncia" />
                  </div>
                ) : <ActionForm action={handleListingReport} submitLabel="Reabrir" variant="ghost"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="open" /></ActionForm>}
              </div>
            </Card>);
        })}</div>
      )}
    </>
  );
}

async function DataRequests({ ctx, all, wanted }: { ctx: Ctx; all: boolean; wanted: number }) {
  const statuses = all ? Object.keys(DSR_STATUS_LABEL) : ["open", "in_progress"];
  const counted = await ctx.supabase.from("data_subject_requests").select("id", { count: "exact", head: true }).in("status", statuses);
  mustData(counted, "total de pedidos LGPD");
  const total = counted.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(wanted, pages); // responder o último pedido da última página não leva a uma página vazia
  const href = (n: number) => `/admin/moderacao?${new URLSearchParams({ aba: "lgpd", ...(all ? { todas: "1" } : {}), pagina: String(n) })}`;
  const data = mustData(await ctx.supabase.from("data_subject_requests").select("id, user_id, kind, status, details, response, created_at, resolved_at, contacted_at, contacted_by")
    .in("status", statuses).order("created_at", { ascending: true }).order("id").range((page - 1) * PAGE, page * PAGE - 1), "pedidos LGPD");
  const list = data as { id: string; user_id: string; kind: keyof typeof DSR_KIND_LABEL; status: keyof typeof DSR_STATUS_LABEL; details: string | null; response: string | null; created_at: string; resolved_at: string | null; contacted_at: string | null; contacted_by: string | null }[];
  // Nome e e-mail do titular: lidos com a chave de serviço só depois da checagem de papel (suporte/admin).
  const people = new Map<string, string>();
  const emails = new Map<string, string>();
  const deleting = (d: (typeof list)[number]) => d.kind === "deletion" && (d.status === "open" || d.status === "in_progress");
  if (list.length) {
    const admin = createAdminClient();
    const { data: profs } = await admin.from("profiles").select("id, full_name").in("id", [...new Set(list.flatMap((d) => (d.contacted_by ? [d.user_id, d.contacted_by] : [d.user_id])))]);
    for (const p of (profs ?? []) as { id: string; full_name: string | null }[]) people.set(p.id, p.full_name ?? "Sem nome");
    // O e-mail só é lido onde é preciso falar com a pessoa antes de excluir.
    await Promise.all(list.filter(deleting).map(async (d) => {
      const { data: found } = await admin.auth.admin.getUserById(d.user_id);
      if (found.user?.email) emails.set(d.id, found.user.email);
    }));
  }
  const age = (iso: string) => Math.floor((nowMs() - new Date(iso).getTime()) / 86400000);
  return (
    <>
      <Filter href="/admin/moderacao?aba=lgpd" all={all} />
      <p className="mb-4 text-sm text-slate-500">A LGPD prevê resposta ao titular em até 15 dias. Pedidos mais antigos aparecem primeiro.</p>
      {list.length === 0 ? <EmptyState title={all ? "Nenhum pedido registrado" : "Nenhum pedido pendente"} /> : (
        <div className="stagger space-y-3">{list.map((d) => {
          const days = age(d.created_at);
          const late = d.status !== "completed" && d.status !== "rejected" && days > 15;
          return (
            <Card key={d.id} className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_380px]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{DSR_KIND_LABEL[d.kind]}</span><span className="text-sm text-slate-500">· {people.get(d.user_id) ?? "Titular"}</span>
                  <span className={`rounded-md px-1.5 text-xs font-semibold ${late ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600"}`}>{DSR_STATUS_LABEL[d.status]} · <span className="num">{days}</span> {plural(days, "dia", "dias")}</span></div>
                <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700">{d.details || <span className="text-slate-500">Sem detalhes.</span>}</p>
                {d.response && <p className="mt-2 rounded-[12px] bg-slate-50 p-3 text-sm whitespace-pre-line"><span className="font-semibold">Resposta: </span>{d.response}</p>}
                {deleting(d) && <Contact id={d.id} email={emails.get(d.id)} at={d.contacted_at} by={d.contacted_by ? people.get(d.contacted_by) ?? "equipe" : null} />}
                <p className="mt-1 text-xs text-slate-500">Aberto em {formatDateTime(d.created_at)}{d.resolved_at ? ` · encerrado em ${formatDateTime(d.resolved_at)}` : ""}</p>
              </div>
              {d.status !== "completed" && d.status !== "rejected" && (
                <ActionForm action={answerDataRequest} submitLabel="Salvar">
                  <input type="hidden" name="id" value={d.id} />
                  <div><label htmlFor={`s-${d.id}`} className="mb-1.5 block text-sm font-semibold">Nova situação</label>
                    <Select id={`s-${d.id}`} name="status" defaultValue="in_progress"><option value="in_progress">Em andamento</option><option value="completed">Concluído</option><option value="rejected">Recusado</option></Select></div>
                  <div><label htmlFor={`a-${d.id}`} className="mb-1.5 block text-sm font-semibold">Resposta ao titular</label><Textarea id={`a-${d.id}`} name="response" maxLength={4000} defaultValue={d.response ?? ""} aria-describedby={`h-${d.id}`} />
                    <p id={`h-${d.id}`} className="mt-1 text-xs text-slate-500">{d.kind === "deletion" ? "Esta resposta fica guardada como prova depois da exclusão: não escreva dados pessoais nela." : `Ao concluir ou recusar, o titular é avisado e lê o texto inteiro em Configurações${integrations.email ? " e por e-mail" : ""}. Em andamento, ele não é avisado.`}</p></div>
                  {d.kind === "deletion" && <label className="flex min-h-11 items-start gap-3 text-sm text-slate-700"><input type="checkbox" name="confirm" className="mt-0.5 size-5 shrink-0" /><span>Confirmo: escolher Concluído exclui os dados pessoais e o acesso de <strong className="break-all">{emails.get(d.id) ?? "esta pessoa"}</strong>. Não pode ser desfeito e só administradores podem fazer.</span></label>}
                </ActionForm>
              )}
            </Card>
          );
        })}</div>
      )}
      {pages > 1 && (
        <nav aria-label="Páginas" className="mt-6 flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link href={href(page - 1)} className={buttonClass("secondary")}><ChevronLeft className="size-4" aria-hidden /> Anterior</Link>}
          <span className="num text-slate-600">{page} de {pages}</span>
          {page < pages && <Link href={href(page + 1)} className={buttonClass("secondary")}>Próxima <ChevronRight className="size-4" aria-hidden /></Link>}
        </nav>
      )}
    </>
  );
}

/** Depois da exclusão não há mais como achar a pessoa: o aviso fica até alguém marcar o contato. */
function Contact({ id, email, at, by }: { id: string; email?: string; at: string | null; by: string | null }) {
  const address = email ? <a href={`mailto:${email}`} className="inline-flex min-h-11 items-center font-semibold break-all underline underline-offset-4">{email}</a> : null;
  if (at) return <p className="mt-2 text-sm text-slate-700">Contato com {address ?? "o titular"} feito em {formatDateTime(at)} por {by}.</p>;
  if (!address) return <div className="mt-3"><Notice tone="error">Não foi possível carregar o e-mail do titular. Recarregue a página antes de continuar.</Notice></div>;
  return (
    <div className="mt-3 space-y-3">
      <Notice tone="warn">Falta falar com o titular: {address}. Envie a resposta para este e-mail antes de excluir. Com a exclusão, o endereço sai do banco e a pessoa não entra mais.</Notice>
      <ActionForm action={markRequesterContacted} submitLabel="Marcar contato como feito" variant="secondary"><input type="hidden" name="id" value={id} /></ActionForm>
    </div>
  );
}

function Filter({ href, all }: { href: string; all: boolean }) {
  return (
    <div className="mb-4 flex gap-2">
      <Link href={href} className={buttonClass(all ? "ghost" : "secondary")} aria-current={!all ? "page" : undefined}>Pendentes</Link>
      <Link href={`${href}&todas=1`} className={buttonClass(all ? "secondary" : "ghost")} aria-current={all ? "page" : undefined}>Todos</Link>
    </div>
  );
}
