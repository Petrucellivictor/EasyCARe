"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Loader2, Mail, MessageCircle, Phone, Send } from "lucide-react";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { formatPhone, whatsappUrl, type ListingContact } from "@/lib/listings";
import { orSessionError } from "@/lib/session-ended";
import { revealContact, sendListingMessage } from "@/app/app/classificados/actions";
import { StableForm } from "./StableForm";

export function ContactPanel({ id, title, loggedIn, viewer }: { id: string; title: string; loggedIn: boolean; viewer: { name: string; contact: string } }) {
  const [contact, setContact] = useState<ListingContact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [pending, start] = useTransition();

  if (!loggedIn) {
    return (
      <div className="space-y-3">
        <Link href={`/entrar?next=/app/classificados/${id}`} className={buttonClass("accent", "w-full")}>Entrar para falar com o vendedor</Link>
        <p className="text-center text-sm text-slate-600">Ainda não tem conta? <Link href="/cadastro" className="font-semibold text-brand-700 underline decoration-accent-500 decoration-2 underline-offset-4">Crie grátis</Link></p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {contact ? (
        <div className="animate-fade-up space-y-2 rounded-[16px] bg-slate-50 p-3">
          {contact.name && <p className="px-1 text-sm">Falar com <span className="font-bold">{contact.name}</span></p>}
          {contact.phone && contact.whatsapp && <a href={whatsappUrl(contact.phone, title)} target="_blank" rel="noopener noreferrer" className={buttonClass("accent", "w-full")}><MessageCircle className="size-4" aria-hidden /> Chamar no WhatsApp</a>}
          {contact.phone && <a href={`tel:+55${contact.phone}`} className={buttonClass("secondary", "num w-full")}><Phone className="size-4" aria-hidden /> {formatPhone(contact.phone)}</a>}
          {contact.email && <a href={`mailto:${contact.email}?subject=${encodeURIComponent(title)}`} className={buttonClass("secondary", "w-full min-w-0")}><Mail className="size-4 shrink-0" aria-hidden /> <span className="truncate">{contact.email}</span></a>}
        </div>
      ) : (
        <button type="button" disabled={pending} className={buttonClass("accent", "w-full")} onClick={() => start(async () => {
          setError(null);
          const r = await orSessionError(revealContact(id));
          if ("contact" in r && r.contact) setContact(r.contact); else setError(r.error ?? "Não foi possível abrir o contato.");
        })}>{pending ? <><Loader2 className="size-4 animate-spin" aria-hidden /> Abrindo…</> : <><Phone className="size-4" aria-hidden /> Ver contato</>}</button>
      )}
      <FormError message={error} />
      {writing ? (
        <StableForm action={sendListingMessage.bind(null, id)} submitLabel={<><Send className="size-4" aria-hidden /> Enviar mensagem</>} submitClassName="w-full" hideOnOk>
          <Field label="Seu nome" htmlFor="m-name" required><Input id="m-name" name="name" defaultValue={viewer.name} required maxLength={80} autoComplete="name" /></Field>
          <Field label="Telefone ou e-mail para a resposta" htmlFor="m-contact" hint="O vendedor vê este contato." required><Input id="m-contact" name="reply_contact" defaultValue={viewer.contact} required maxLength={160} /></Field>
          <Field label="Mensagem" htmlFor="m-body" required><Textarea id="m-body" name="body" required minLength={10} maxLength={1000} defaultValue="Olá! O veículo ainda está disponível?" /></Field>
        </StableForm>
      ) : <button type="button" onClick={() => setWriting(true)} className={buttonClass("secondary", "w-full")}><Send className="size-4" aria-hidden /> Enviar mensagem</button>}
    </div>
  );
}
