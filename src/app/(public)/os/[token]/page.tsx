import type { Metadata } from "next";
import Link from "next/link";
import { Phone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getSessionAuth } from "@/lib/auth";
import { mustData } from "@/lib/db-result";
import { formatBRL, formatDate, formatDateTime, itemTotalCents, vehicleLabel } from "@/lib/format";
import { QUOTE_DECISION_LABEL } from "@/lib/labels";
import { hashToken } from "@/lib/tokens";
import { answerOrigin, LINK_TOKEN, parsePublicOrder } from "@/lib/walk-in";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { Card, LinkButton, Notice, buttonClass } from "@/components/ui/primitives";
import { Plate } from "@/components/vehicle/Plate";
import { OrderFiles } from "@/components/workshop/OrderFiles";
import { SoItemsTable } from "@/components/workshop/SoItemsTable";
import { PaymentSummary } from "@/components/workshop/PaymentSummary";
import { QuoteTwin } from "@/components/workshop/QuoteTwin";
import { SoStatus, SoTrail } from "@/components/workshop/SoStatus";
import { warrantyLimit } from "@/components/workshop/WarrantyList";
import { ClaimCard, type ClaimSession } from "./ClaimCard";
import { answerOrder } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sua ordem de serviço", robots: { index: false, follow: false }, referrer: "no-referrer" };

const CLOSED = {
  not_found: { title: "Ordem de serviço não encontrada", text: "O endereço pode estar incompleto. Peça um novo link à oficina." },
  revoked: { title: "Este link foi encerrado", text: "Se o veículo já está na sua conta, entre para ver a OS em Agendamentos. Se não, peça um novo link à oficina." },
  expired: { title: "Este link expirou", text: "O prazo deste endereço terminou. Peça um novo link à oficina." },
} as const;

/** Serviço de login fora do ar não derruba a OS: só o cartão da garagem espera. */
async function claimSession(): Promise<ClaimSession> {
  try {
    const auth = await getSessionAuth();
    return !auth ? "none" : auth.needsMfa ? "mfa" : "ok";
  } catch { return "down"; }
}

/** OS vista e respondida por quem recebeu o link, sem conta. Só chegam aqui os campos filtrados pelo banco. */
export default async function PublicOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data: unknown = LINK_TOKEN.test(token) ? mustData(await (await createClient()).rpc("order_by_link", { p_token_hash: hashToken(token) }), "ordem de serviço") : { status: "not_found" };
  const o = parsePublicOrder(data);
  if (o.status === "claimed") {
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <Card className="p-6"><h1 className="mb-2 text-xl font-bold">O veículo está na sua garagem</h1><p className="text-[15px] text-slate-600">Este link foi encerrado. Você acompanha esta ordem de serviço e responde à oficina pela sua conta.</p><LinkButton href={`/app/agendamentos/os/${o.order_id}`} className="mt-5">Abrir a ordem de serviço</LinkButton></Card>
      </main>
    );
  }
  if (o.status !== "ok") {
    const c = CLOSED[o.status];
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <Card className="p-6"><h1 className="mb-2 text-xl font-bold">{c.title}</h1><p className="text-[15px] text-slate-600">{c.text}</p><Link href="/" className={buttonClass("secondary", "mt-5")}>Conhecer o EasyCARe</Link></Card>
      </main>
    );
  }
  const { order, vehicle, workshop } = o;
  const session = o.staff ? "down" : await claimSession();
  const closed = order.status === "delivered" || order.status === "canceled";
  const pending = o.items.filter((i) => i.approval_status === "pending");
  const answering = pending.length > 0 && !closed;
  const total = Math.max(0, o.items.filter((i) => i.approval_status !== "rejected").reduce((t, i) => t + itemTotalCents(i), 0) - order.discount_cents);
  const twin = <QuoteTwin type={vehicle.vehicle_type} electric={vehicle.electric} items={o.items} className="mb-4" />;
  const fileHref = (id: string) => `/os/${token}/arquivo/${id}`;

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
      <header className="animate-fade-up">
        <p className="text-[15px] font-semibold text-slate-600">{workshop.name}</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
          <h1 className="text-[34px] leading-[1.02] font-semibold sm:text-[46px]">Ordem de serviço <span className="num">#{order.number}</span></h1>
          <SoStatus status={order.status} className="font-display text-[19px] font-semibold" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
          {vehicle.plate && <Plate plate={vehicle.plate} type={vehicle.vehicle_type} size="sm" />}
          <span className="font-semibold">{vehicleLabel(vehicle)}</span>
          <span className="text-slate-600">Aberta em <span className="num">{formatDate(order.created_at)}</span>{order.estimated_completion && !closed && <>, previsão <span className="num">{formatDateTime(order.estimated_completion)}</span></>}</span>
        </div>
      </header>

      {/* O link não traz as datas de cada etapa, e cancelada não mostra até onde foi. */}
      {order.status !== "canceled" && <SoTrail status={order.status} reached={[]} />}

      {workshop.suspended && !closed && <Notice tone="warn">Oficina suspensa pela equipe EasyCARe. Combine o andamento e a retirada direto com a oficina.</Notice>}
      {order.status === "ready_for_pickup" && <Notice tone="success">O veículo está pronto para retirada.</Notice>}

      <Card className="p-5 sm:p-6">
        <h2 className="mb-3 text-[22px] font-bold">Orçamento</h2>
        {answering && !o.staff ? (
          <ActionForm action={answerOrder.bind(null, token)} submitLabel="Enviar resposta" pendingText="Enviando…">
            <input type="hidden" name="seen" value={o.quote} />
            {twin}
            <Notice tone="warn">Nenhum serviço é feito sem a sua aprovação. Desmarque o que não quiser fazer agora.</Notice>
            <SoItemsTable items={o.items} discountCents={order.discount_cents} soId="" planNames={{}} selectable />
            <p className="flex justify-between gap-3 rounded-[10px] bg-slate-50 p-3 text-[15px] font-semibold"><span>Total se você aprovar tudo</span><span className="num">{formatBRL(total)}</span></p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sua resposta" htmlFor="decision"><Select id="decision" name="decision" defaultValue="approve"><option value="approve">Aprovar itens marcados</option><option value="reject">Recusar todo o orçamento</option><option value="clarify">Tenho uma dúvida</option></Select></Field>
              <Field name="signer" label="Seu nome" htmlFor="signer" required><Input id="signer" name="signer" required minLength={2} maxLength={120} autoComplete="name" /></Field>
              <div className="sm:col-span-2"><Field label="Mensagem para a oficina" htmlFor="note" hint="Obrigatória se você tiver uma dúvida."><Input id="note" name="note" maxLength={1000} /></Field></div>
            </div>
          </ActionForm>
        ) : (
          <>
            {twin}
            {answering && <div className="my-4"><Notice tone="info">Você está na conta da oficina. O cliente vê aqui os campos para responder. Para registrar o que ele disse por telefone, use a OS no painel.</Notice></div>}
            <SoItemsTable items={o.items} discountCents={order.discount_cents} soId="" planNames={{}} />
          </>
        )}
        {o.answers.length > 0 && (
          <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="text-[17px] font-bold">Respostas</h3>
            <ul className="mt-1 space-y-1.5 text-[15px]">{o.answers.map((a) => <li key={a.decided_at}><strong>{QUOTE_DECISION_LABEL[a.decision]}</strong>{a.note && <>: “{a.note}”</>} <span className="text-slate-600"><span className="num">{formatDateTime(a.decided_at)}</span>, {answerOrigin(a)}</span></li>)}</ul>
          </div>
        )}
      </Card>

      {o.payment && <PaymentSummary data={o.payment} canceled={order.status === "canceled"} className="p-5 sm:p-6" />}

      {session !== "down" && o.claim && <ClaimCard token={token} state={o.claim} session={session} workshop={workshop} />}

      {(order.requested_services || order.diagnosis || order.recommended_services) && (
        <Card className="p-5 sm:p-6"><dl className="space-y-3 text-[15px]">
          {order.requested_services && <div><dt className="text-slate-600">Pedido</dt><dd className="whitespace-pre-line">{order.requested_services}</dd></div>}
          {order.diagnosis && <div><dt className="text-slate-600">Diagnóstico da oficina</dt><dd className="whitespace-pre-line">{order.diagnosis}</dd></div>}
          {order.recommended_services && <div><dt className="text-slate-600">Recomendado para o futuro</dt><dd className="whitespace-pre-line">{order.recommended_services}</dd></div>}
        </dl></Card>
      )}

      {o.files.length > 0 && <Card className="p-5 sm:p-6"><h2 className="mb-3 text-[22px] font-bold">Fotos e documentos</h2><OrderFiles files={o.files.map((f) => ({ ...f, href: fileHref(f.id), thumb: f.mime_type.startsWith("image/") ? fileHref(f.id) : undefined }))} /></Card>}

      {o.warranties.length > 0 && <Card className="p-5 sm:p-6"><h2 className="text-[22px] font-bold">Garantias</h2><ul className="mt-1 divide-y divide-slate-200 text-[15px]">{o.warranties.map((g, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4 py-2"><span className="font-medium">{g.part_name}</span><span className="num text-slate-600">{warrantyLimit(g, vehicle.vehicle_type) || "Sem prazo informado"}</span></li>)}</ul></Card>}

      <footer className="space-y-2 text-[15px] text-slate-600">
        {workshop.phone && <p><a href={`tel:${workshop.phone}`} className={buttonClass("secondary")}><Phone className="size-4" aria-hidden /> Ligar para a oficina <span className="num">{workshop.phone}</span></a></p>}
        <p>Este endereço é só seu: quem tiver o link vê esta página. Seus dados foram cadastrados pela oficina, e é a ela que você pede correção ou remoção. Veja a <Link href="/privacidade" className="link">Política de Privacidade</Link>.</p>
      </footer>
    </main>
  );
}
