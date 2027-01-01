import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, ExternalLink, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { Card, EmptyState, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Plate } from "@/components/vehicle/Plate";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { ListingStatusChip } from "@/components/listing/ListingStatusChip";
import { RemoveListingForm } from "@/components/listing/RemoveListingForm";
import { SensitiveData } from "@/components/listing/SensitiveData";
import { StableForm } from "@/components/listing/StableForm";
import { formatBRL, formatDateTime } from "@/lib/format";
import { LISTING_STATUS_LABEL, LISTING_STATUSES, type ListingStatus } from "@/lib/listings";
import { verificationAvailable } from "@/lib/listings-server";
import type { VehicleType } from "@/lib/types";
import { decideVerification } from "./actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Classificados" };
const PAGE = 30;

interface Row {
  id: string; title: string; status: ListingStatus; price_cents: number; city: string; state: string; is_verified: boolean; is_demo: boolean; created_at: string; published_at: string | null;
  removal_reason: string | null; removed_by_team: boolean; vehicle_label: string; vehicle_type: VehicleType; seller_name: string | null; org_name: string; open_reports: number; photo_count: number;
  verification_id: string | null; verification_plate: string | null; submitted_at: string | null; review_notes: string | null; attempts: number; total: number;
}

export default async function AdminListingsPage({ searchParams }: { searchParams: Promise<{ aba?: string; q?: string; status?: string; pagina?: string }> }) {
  const sp = single(await searchParams);
  const ctx = await requireStaff(["moderator", "admin"]);
  const list = sp.aba === "anuncios";
  const status = LISTING_STATUSES.find((s) => s === sp.status) ?? null;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.trunc(Number(sp.pagina)) || 1);
  const [{ data, error }, { data: pendingRows }] = await Promise.all([
    ctx.supabase.rpc("admin_listings", { p_status: list ? status : "pending_verification", p_search: list ? q || null : null, p_limit: PAGE, p_offset: (page - 1) * PAGE }),
    ctx.supabase.rpc("admin_listings", { p_status: "pending_verification", p_limit: 1 }),
  ]);
  const rows = (data ?? []) as Row[];
  const pending = ((pendingRows ?? []) as Row[])[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil((rows[0]?.total ?? 0) / PAGE));
  const href = (p: number) => `/admin/classificados?${new URLSearchParams({ ...(list ? { aba: "anuncios" } : {}), ...(q ? { q } : {}), ...(status ? { status } : {}), pagina: String(p) })}`;

  return (
    <>
      <PageHeader title="Classificados" description="Confira o documento, o RENAVAM, o chassi e a placa antes de publicar. A análise é documental: não é consulta ao Detran nem garantia mecânica." />
      <nav className="mb-6" aria-label="Seções">
        <ul className="flex w-fit gap-1 rounded-[14px] bg-slate-100 p-1">
          {([["fila", "Análise de documentos", !list], ["anuncios", "Todos os anúncios", list]] as const).map(([id, label, on]) => (
            <li key={id}><Link href={id === "fila" ? "/admin/classificados" : "/admin/classificados?aba=anuncios"} aria-current={on ? "page" : undefined}
              className={`inline-flex min-h-11 items-center gap-2 rounded-[10px] px-3.5 text-sm font-medium transition-colors ${on ? "bg-panel text-ink shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-ink"}`}>{label}
              {id === "fila" && pending > 0 && <span className="num rounded-full bg-accent-500 px-1.5 text-xs font-bold text-brand-950">{pending}</span>}</Link></li>
          ))}
        </ul>
      </nav>
      {error && <Notice tone="error">Não foi possível carregar os anúncios. Tente de novo.</Notice>}
      {!error && !list && <Queue rows={rows} available={verificationAvailable()} />}
      {!error && list && (
        <>
          <form className="mb-5 grid gap-3 sm:grid-cols-[1fr_200px_auto]" role="search">
            <input type="hidden" name="aba" value="anuncios" />
            <label htmlFor="q" className="sr-only">Buscar</label>
            <Input id="q" name="q" defaultValue={q} placeholder="Título, veículo, placa, vendedor ou cidade" />
            <label htmlFor="status" className="sr-only">Situação</label>
            <Select id="status" name="status" defaultValue={status ?? ""}><option value="">Todas as situações</option>{LISTING_STATUSES.map((s) => <option key={s} value={s}>{LISTING_STATUS_LABEL[s]}</option>)}</Select>
            <button className={buttonClass("primary", "min-h-12")}><Search className="size-4" aria-hidden /> Buscar</button>
          </form>
          <AllListings rows={rows} />
        </>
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

function Queue({ rows, available }: { rows: Row[]; available: boolean }) {
  return (
    <>
      {!available && <div className="mb-5"><Notice tone="warn"><span className="font-bold">Verificação indisponível.</span> DATA_ENCRYPTION_KEY não está configurada (32 bytes em base64). Vendedores não conseguem enviar documentos e não dá para abrir os já enviados.</Notice></div>}
      {rows.length === 0 ? <EmptyState icon={<ClipboardCheck className="size-6" />} title="Nenhum documento para analisar" description="Novos envios aparecem aqui, do mais antigo para o mais novo." /> : (
        <div className="stagger space-y-4">
          {rows.map((r) => r.verification_id && (
            <Card key={r.verification_id} className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className="min-w-0 space-y-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">Enviado em <span className="num">{formatDateTime(r.submitted_at)}</span>
                    {r.attempts > 1 && <span className="rounded-full bg-status-soon/15 px-2 py-0.5 font-bold text-status-soon-ink"><span className="num">{r.attempts}</span>º envio</span>}</div>
                  <h2 className="mt-1.5 text-lg font-bold">{r.title}</h2>
                  <p className="mt-1 text-sm text-slate-600"><span className="num font-semibold text-ink">{formatBRL(r.price_cents)}</span> · {r.city}, {r.state} · <span className="num">{r.photo_count}</span> {r.photo_count === 1 ? "foto" : "fotos"}</p>
                  <p className="mt-1 text-sm text-slate-600">Vendedor: {r.seller_name ?? "Sem nome"} ({r.org_name})</p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {r.verification_plate && <Plate plate={r.verification_plate} size="lg" />}
                  <div className="text-sm"><div className="text-xs text-slate-500">Cadastro na garagem</div><div className="flex items-center gap-1.5 font-semibold"><VehicleTypeIcon type={r.vehicle_type} className="size-4" /> {r.vehicle_label}</div></div>
                </div>
                <SensitiveData id={r.verification_id} />
                <Link href={`/app/classificados/${r.id}`} target="_blank" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4"><ExternalLink className="size-4" aria-hidden /> Ver prévia do anúncio</Link>
              </div>
              <div className="lg:border-l lg:border-slate-200 lg:pl-6">
                <h3 className="font-bold">Decisão</h3>
                <p className="mt-1 mb-4 text-sm text-slate-600">O nome, a placa, o RENAVAM e o chassi do documento precisam bater com o que foi enviado.</p>
                <StableForm action={decideVerification} submitLabel="Recusar" variant="danger" hideOnOk
                  submitName="decision" submitValue="reject" extraButtons={[{ name: "decision", value: "approve", label: "Aprovar e publicar", variant: "accent" }]}>
                  <input type="hidden" name="id" value={r.verification_id} />
                  <Field label="Observação para o vendedor" htmlFor={`n-${r.id}`} hint="Obrigatória para recusar. Não escreva RENAVAM nem chassi."><Textarea id={`n-${r.id}`} name="notes" maxLength={1000} /></Field>
                </StableForm>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function AllListings({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return <EmptyState title="Nenhum anúncio encontrado" description="Mude a busca ou a situação." />;
  return (
    <div className="stagger space-y-3">
      {rows.map((r) => (
        <Card key={r.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><ListingStatusChip status={r.status} />
                {r.is_demo && <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-bold text-brand-950">DEMO</span>}
                {r.open_reports > 0 && <Link href="/admin/moderacao?aba=denuncias" className="rounded-full bg-status-overdue/12 px-2.5 py-0.5 text-xs font-bold text-status-overdue-ink hover:underline"><span className="num">{r.open_reports}</span> {r.open_reports === 1 ? "denúncia aberta" : "denúncias abertas"}</Link>}</div>
              <h2 className="mt-2 font-bold"><Link href={`/app/classificados/${r.id}`} target="_blank" className="hover:underline">{r.title}</Link></h2>
              <p className="mt-0.5 text-sm text-slate-600">{r.vehicle_label}</p>
              <p className="mt-0.5 text-sm text-slate-600"><span className="num font-semibold text-ink">{formatBRL(r.price_cents)}</span> · {r.city}, {r.state} · {r.seller_name ?? "Sem nome"}</p>
              <p className="mt-1 text-xs text-slate-500">Criado em <span className="num">{formatDateTime(r.created_at)}</span>{r.published_at && <> · no ar desde <span className="num">{formatDateTime(r.published_at)}</span></>}</p>
              {r.removal_reason && <p className="mt-2 text-sm text-status-overdue-ink">Removido pela equipe: {r.removal_reason}</p>}
            </div>
            {r.status !== "sold" && r.status !== "removed" && (
              <details className="group w-full sm:w-80">
                <summary className={buttonClass("danger", "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>Remover… <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></summary>
                <div className="mt-3"><RemoveListingForm id={r.id} /></div>
              </details>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}
