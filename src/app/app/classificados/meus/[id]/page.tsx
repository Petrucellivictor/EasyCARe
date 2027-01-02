import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ExternalLink, FileCheck2, LockKeyhole, MessageSquare } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { Card, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Field, Input } from "@/components/ui/form";
import { Plate } from "@/components/vehicle/Plate";
import { ListingActions } from "@/components/listing/ListingActions";
import { ListingFields, type ListingValues } from "@/components/listing/ListingFields";
import { ListingStatusChip } from "@/components/listing/ListingStatusChip";
import { PhotoManager } from "@/components/listing/PhotoManager";
import { StableForm } from "@/components/listing/StableForm";
import { formatDateTime, formatDay, vehicleLabel } from "@/lib/format";
import { isUuid, replyLink, VERIFIED_SHORT, verifiedText, type ListingStatus } from "@/lib/listings";
import type { VehicleType } from "@/lib/types";
import { isWatercraft } from "@/lib/usage";
import { verificationAvailable } from "@/lib/listings-server";
import { markMessagesRead, submitVerification, updateListing } from "../../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Gerenciar anúncio" };

type Row = ListingValues & {
  id: string; org_id: string; vehicle_id: string; status: ListingStatus; is_demo: boolean; is_verified: boolean; verified_at: string | null; removal_reason: string | null;
  vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType } | null;
  listing_photos: { id: string; position: number }[];
  listing_verifications: { id: string; status: "pending" | "approved" | "rejected"; created_at: string; reviewed_at: string | null; review_notes: string | null }[];
};
interface Msg { id: string; sender_name: string; reply_contact: string; body: string; read_at: string | null; created_at: string }

export default async function ManageListingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ novo?: string }> }) {
  const [{ id }, { novo }] = await Promise.all([params, searchParams.then(single)]);
  if (!isUuid(id)) notFound();
  const ctx = await getContext();
  const res = await ctx.supabase.from("vehicle_listings").select(
    `id, org_id, vehicle_id, title, price_cents, description, condition, city, state, contact_name, contact_phone, contact_email, contact_whatsapp, show_maintenance_history,
     status, is_demo, is_verified, verified_at, removal_reason, vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type), listing_photos(id, position),
     listing_verifications(id, status, created_at, reviewed_at, review_notes)`).eq("id", id).maybeSingle();
  const l = mustData(res, "anúncio") as unknown as Row | null;
  // A moderação também lê a tabela pelo RLS; esta tela é só da conta dona.
  const role = ctx.memberships.find((m) => m.org_id === l?.org_id)?.role;
  if (!l || !role) notFound();
  const manage = canManage(role);
  const open = l.status !== "sold" && l.status !== "removed";
  const msgRes = await ctx.supabase.from("listing_messages").select("id, sender_name, reply_contact, body, read_at, created_at").eq("listing_id", id).order("created_at", { ascending: false }).limit(100);
  const messages = mustData(msgRes, "mensagens do anúncio") as Msg[];
  const unread = messages.filter((m) => !m.read_at).length;
  const photos = [...l.listing_photos].sort((a, b) => a.position - b.position).map((p) => p.id);
  const last = [...l.listing_verifications].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const step = l.status === "draft" ? 1 : l.status === "pending_verification" ? 2 : 3;

  return (
    <>
      <PageHeader eyebrow={<Link href="/app/classificados?aba=meus" className="-my-3 inline-flex min-h-11 items-center hover:underline">Meus anúncios</Link>} title={l.title}
        description={<span className="flex flex-wrap items-center gap-2"><ListingStatusChip status={l.status} />{l.vehicles && vehicleLabel(l.vehicles)}{l.is_demo && <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[13px] font-bold text-brand-950">DEMO</span>}</span>}
        actions={<LinkButton href={`/app/classificados/${l.id}`} variant="secondary"><ExternalLink className="size-4" aria-hidden /> {l.status === "published" ? "Ver anúncio" : "Ver prévia"}</LinkButton>} />
      {novo && <div className="mb-5"><Notice tone="success">Rascunho criado. Agora envie as fotos e peça a análise dos documentos.</Notice></div>}
      {l.removal_reason && <div className="mb-5"><Notice tone="error">Removido pela equipe do EasyCARe. Motivo: {l.removal_reason}</Notice></div>}
      {open && !l.is_demo && <Steps step={step} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <Card className="p-5 sm:p-6">
            <div className="mb-4 flex items-baseline justify-between gap-3"><h2 className="text-[22px] font-bold">Fotos</h2><span className="num text-sm text-slate-600">{photos.length} de 12</span></div>
            <PhotoManager listingId={l.id} photos={photos} editable={open && manage} />
            {!open && photos.length === 0 && <p className="text-sm text-slate-600">Este anúncio não teve fotos.</p>}
          </Card>
          <div className="lg:hidden">{messages.length > 0 && <a href="#mensagens" className={buttonClass("secondary", "w-full")}><MessageSquare className="size-4" aria-hidden /> Mensagens{unread > 0 && ` (${unread} ${unread === 1 ? "nova" : "novas"})`}</a>}</div>
          {open && manage && (
            <Card className="p-5 sm:p-6">
              <h2 className="text-[22px] font-bold">Dados do anúncio</h2>
              <p className="mt-1 mb-5 text-sm text-slate-600">{l.is_verified ? "Preço, descrição e contato mudam sem perder a verificação. Um título novo ou uma foto nova manda o anúncio de volta para análise." : "Você pode mudar estes dados a qualquer momento."}</p>
              <StableForm action={updateListing.bind(null, l.id)} submitLabel="Salvar alterações" pendingText="Salvando…" className="space-y-5"><ListingFields v={l} /></StableForm>
            </Card>
          )}
          <section id="mensagens" className="scroll-mt-24">
            <Card className="p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[22px] font-bold">Mensagens{unread > 0 && <span className="ml-2 rounded-full bg-accent-500 px-2 py-0.5 text-[13px] font-bold text-brand-950"><span className="num">{unread}</span> {unread === 1 ? "nova" : "novas"}</span>}</h2>
                {unread > 0 && <form action={async () => { "use server"; await markMessagesRead(id); }}><button className={buttonClass("ghost")}><Check className="size-4" aria-hidden /> Marcar como lidas</button></form>}
              </div>
              {!manage ? <p className="text-sm text-slate-600">As mensagens aparecem para o titular, administradores e gestores.</p>
                : messages.length === 0 ? <p className="text-sm text-slate-600">Nenhuma mensagem ainda. Você recebe um aviso no app quando alguém escrever.</p> : (
                <ul className="-mx-5 divide-y divide-slate-200 border-t border-slate-200 sm:-mx-6">
                  {messages.map((m) => {
                    const reply = replyLink(m.reply_contact, l.title);
                    return (
                      <li key={m.id} className={`px-5 py-4 text-[15px] sm:px-6 ${m.read_at ? "" : "bg-accent-50"}`}>
                        <div className="flex flex-wrap justify-between gap-x-3"><span className="font-bold">{m.sender_name}</span><span className="num text-[13px] text-slate-600">{formatDateTime(m.created_at)}</span></div>
                        <p className="mt-1.5 break-words whitespace-pre-line">{m.body}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-3">{reply && <a href={reply.href} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>{reply.label}</a>}<span className="num text-[13px] break-all text-slate-600">{m.reply_contact}</span></div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </section>
        </div>

        <div className={`space-y-6 lg:sticky lg:top-6 ${l.status === "draft" ? "" : "max-lg:row-start-1"}`}>
          {!l.is_demo && <Card className="p-5"><Verification l={l} last={last} manage={manage} available={verificationAvailable()} /></Card>}
          {open && manage && <Card className="p-5"><h2 className="mb-3 text-[19px] font-bold">Situação</h2><ListingActions id={l.id} status={l.status} /></Card>}
        </div>
      </div>
    </>
  );
}

function Steps({ step }: { step: number }) {
  const items = ["Anúncio e fotos", "Análise dos documentos", "No ar"];
  return (
    <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Etapas do anúncio">
      {items.map((t, i) => {
        const n = i + 1;
        const done = n < step || step === 3;
        return (
          <li key={t} aria-current={n === step ? "step" : undefined}>
            <span className={`block h-1.5 rounded-full ${done ? "bg-accent-500" : n === step ? "bg-brand-500" : "bg-slate-200"}`} aria-hidden />
            <span className={`mt-2 block text-[13px] sm:text-sm ${n === step ? "font-bold" : "text-slate-600"}`}>{t}{done && <span className="sr-only"> (concluída)</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Verification({ l, last, manage, available }: { l: Row; last: Row["listing_verifications"][number] | undefined; manage: boolean; available: boolean }) {
  if (l.is_verified) {
    return (<><h2 className="flex items-center gap-2 font-bold text-accent-700"><FileCheck2 className="size-5" aria-hidden /> {VERIFIED_SHORT}</h2>
      <p className="mt-2 text-sm text-slate-600">Aprovado em <span className="num">{formatDay(l.verified_at)}</span>. {verifiedText(l.vehicles?.vehicle_type ?? "car")}</p></>);
  }
  if (l.status === "pending_verification") {
    return (<><h2 className="text-[19px] font-bold">Em análise</h2>
      <p className="mt-2 text-sm text-slate-600">Enviado em <span className="num">{formatDateTime(last?.created_at)}</span>. Se for aprovado, o anúncio vai ao ar na hora e você recebe um aviso. Enquanto isso, ainda dá para melhorar fotos e texto.</p></>);
  }
  if (l.status !== "draft") return (<><h2 className="text-[19px] font-bold">Análise dos documentos</h2><p className="mt-2 text-sm text-slate-600">Este anúncio foi encerrado sem análise aprovada.</p></>);
  const water = l.vehicles ? isWatercraft(l.vehicles.vehicle_type) : false;
  const ident = (water ? l.vehicles?.hull_registration : l.vehicles?.plate) ?? null;
  const edit = `/app/veiculos/${l.vehicle_id}/editar`;
  return (
    <>
      <h2 className="text-[19px] font-bold">Análise dos documentos</h2>
      <p className="mt-1.5 text-sm text-slate-600">A equipe confere o documento antes de publicar. Não é uma consulta oficial {water ? "à Marinha" : "ao Detran"}.</p>
      {last?.status === "rejected" && <div className="mt-4"><Notice tone="error"><span className="font-bold">Análise recusada em {formatDay(last.reviewed_at)}.</span> {last.review_notes}</Notice></div>}
      <div className="mt-4">
        {!available ? <Notice tone="warn"><span className="font-bold">Verificação indisponível.</span> A chave que protege os dados do documento não está configurada neste ambiente, então o anúncio não pode ser enviado agora. O rascunho fica salvo.</Notice>
          : !manage ? <Notice tone="info">Peça a um titular, administrador ou gestor da conta para enviar os documentos.</Notice>
          : !ident ? <Notice tone="warn">Cadastre {water ? "a inscrição" : "a placa"} em <Link href={edit} className="font-bold underline">dados do veículo</Link> para pedir a análise.</Notice> : (
          <StableForm action={submitVerification.bind(null, l.id)} submitLabel="Enviar para análise" variant="accent" submitClassName="w-full">
            <div className="flex items-center justify-between gap-3 rounded-[10px] bg-slate-50 p-3"><span className="text-sm text-slate-600">{water ? "Inscrição na garagem" : "Placa da garagem"}<Link href={edit} className="block text-[13px] font-semibold text-brand-700 underline underline-offset-2">Corrigir</Link></span>{water ? <b className="num text-right break-all">{ident}</b> : <Plate plate={ident} />}</div>
            {water ? (
              <Field label="Número do casco" htmlFor="hull_number" hint="Opcional. Preencha quando constar no título ou estiver gravado no casco."><Input id="hull_number" name="hull_number" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} className="num uppercase" /></Field>
            ) : <>
            <Field label="RENAVAM" htmlFor="renavam" hint="11 números." required><Input id="renavam" name="renavam" inputMode="numeric" autoComplete="off" required maxLength={14} className="num" /></Field>
            <Field label="Chassi" htmlFor="chassis" hint="17 letras e números." required><Input id="chassis" name="chassis" autoComplete="off" autoCapitalize="characters" spellCheck={false} required maxLength={24} className="num uppercase" /></Field>
            </>}
            <Field label={water ? "Título de inscrição" : "Documento do veículo"} htmlFor="document" hint={water ? "TIE ou TIEM em PDF ou foto, até 10 MB." : "CRLV-e ou CRV em PDF ou foto, até 10 MB."} required><Input id="document" name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required className="file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-[13px] file:font-bold file:text-brand-800" /></Field>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="declaration" required className="mt-0.5 size-5 shrink-0 accent-brand-500" /> Declaro que os dados são verdadeiros e que posso vender {water ? "esta embarcação" : "este veículo"}.</label>
            <p className="flex items-start gap-2 text-[13px] text-slate-600"><LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {water ? "O número do casco é guardado cifrado. Ele e o título nunca aparecem" : "RENAVAM e chassi são guardados cifrados. Nunca aparecem"} no anúncio, e cada consulta da equipe fica registrada.</p>
          </StableForm>
        )}
      </div>
    </>
  );
}
