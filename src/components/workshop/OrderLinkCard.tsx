"use client";
import { useActionState, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { closeOrderLinks, createOrderLink, type LinkState } from "@/app/app/oficina/balcao-actions";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { FormError, SubmitButton } from "@/components/ui/form";
import { Button, buttonClass } from "@/components/ui/primitives";
import { orderMessage, whatsappHref, whatsappNumber } from "@/lib/walk-in";
import type { ServiceOrderItem } from "@/lib/types";

/** Link da OS para quem não usa o app. O endereço aparece só na hora em que é criado. */
export function OrderLinkCard({ soId, active, views, lastView, message, phone, canCreate }: {
  soId: string; active: number; views: number; lastView: string | null; phone: string | null; canCreate: boolean;
  message: { workshop: string; number: number; customer: string | null; pending: Pick<ServiceOrderItem, "quantity" | "unit_price_cents">[] };
}) {
  const [state, act, pending] = useActionState<LinkState, FormData>(createOrderLink.bind(null, soId), undefined);
  const [copied, setCopied] = useState<{ url: string; ok: boolean } | null>(null);
  const url = state?.url;
  const copy = async () => {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setCopied({ url, ok: true }); } catch { setCopied({ url, ok: false }); }
  };
  const done = copied && copied.url === url ? copied : null;
  return (
    <div className="space-y-3 text-[15px]">
      <p className="text-slate-600">Sem criar conta, o cliente acompanha a OS, vê os arquivos e responde ao orçamento. Quem tiver o link consegue abrir e responder, então envie só para ele.</p>
      {url && (
        <div role="status" className="animate-fade-up rounded-[10px] bg-slate-50 p-4 ring-1 ring-slate-200 ring-inset">
          <p className="font-semibold">Link pronto</p>
          <p className="text-slate-600">O endereço completo só aparece agora. Se perder, crie outro.</p>
          <code className="num mt-2 block rounded-[10px] bg-panel p-3 text-[13px] leading-relaxed break-all ring-1 ring-slate-200 select-all" data-testid="order-link">{url}</code>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={whatsappHref(phone, orderMessage({ ...message, url }))} target="_blank" rel="noreferrer" className={buttonClass("primary")}><MessageCircle className="size-4" aria-hidden /> {whatsappNumber(phone) ? "Abrir no WhatsApp" : "Abrir o WhatsApp e escolher o contato"}</a>
            <Button type="button" variant="secondary" onClick={copy}>{done?.ok ? <><Check className="size-4" aria-hidden /> Copiado</> : <><Copy className="size-4" aria-hidden /> Copiar link</>}</Button>
          </div>
          {done && !done.ok && <p className="mt-2 text-slate-600" role="alert">O navegador não permitiu copiar. Selecione o endereço e copie.</p>}
        </div>
      )}
      {active > 0 && <p><b className="num">{active}</b> {active === 1 ? "link ativo" : "links ativos"}. {views > 0 ? <>Aberto <span className="num">{views}</span> {views === 1 ? "vez" : "vezes"}, a última em <span className="num">{lastView}</span>. Conta também recargas e a prévia do WhatsApp.</> : "Ainda não foi aberto."}</p>}
      <div className="flex flex-wrap items-start gap-2">
        {canCreate && <form action={act}><SubmitButton pending={pending} variant={url || active ? "secondary" : "primary"} pendingText="Criando…">{url || active ? "Criar outro link" : "Criar link para o cliente"}</SubmitButton></form>}
        {active > 0 && <ConfirmForm action={closeOrderLinks} fields={{ id: soId }} variant="ghost" label="Encerrar links" confirm="Encerrar" question="Nenhum link já enviado desta OS vai abrir. Você pode criar outro depois." />}
      </div>
      {!pending && <FormError message={state?.error} />}
    </div>
  );
}
