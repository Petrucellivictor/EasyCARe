import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { Card } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Textarea } from "@/components/ui/form";
import { chatHref, type ChatSide } from "@/lib/chat";
import { loadMessages, loadSenderNames } from "@/lib/chat-server";
import { sendFirstSoMessage } from "@/app/app/chat/actions";
import { ChatThread } from "./ChatThread";

/** Conversa da OS dentro da página da ordem de serviço. */
export async function ChatPanel({ supabase, serviceOrderId, userId, side, otherLabel, canceled, hasItems, readOnly }: {
  supabase: SupabaseClient; serviceOrderId: string; userId: string; side: ChatSide; otherLabel: string; canceled?: boolean; hasItems?: boolean; readOnly?: string;
}) {
  const { data: conv } = await supabase.from("chat_conversations").select("id").eq("service_order_id", serviceOrderId).maybeSingle();
  const id = conv?.id as string | undefined;
  const [messages, names] = id ? await Promise.all([loadMessages(supabase, id), loadSenderNames(supabase, id)]) : [[], {}];
  return (
    <Card id="conversa" className="scroll-mt-24 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="font-bold">Conversa</h2>
        {id && <Link href={chatHref(side, id)} className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">Abrir em tela cheia</Link>}
      </div>
      {id ? (
        <ChatThread conversationId={id} side={side} userId={userId} otherLabel={otherLabel} initial={messages} names={names} closed={canceled} readOnly={readOnly}
          quoteSoId={side === "workshop" && hasItems ? serviceOrderId : null} className="h-[30rem] border-t border-slate-200" />
      ) : canceled ? <p className="px-5 pb-5 text-sm text-slate-500">Nenhuma mensagem trocada nesta OS.</p> : readOnly ? <p className="px-5 pb-5 text-sm text-slate-600">{readOnly}</p> : (
        <div className="px-5 pb-5">
          <ActionForm action={sendFirstSoMessage} submitLabel="Enviar" pendingText="Enviando…" variant="secondary">
            <input type="hidden" name="so" value={serviceOrderId} /><input type="hidden" name="side" value={side} />
            <Field label={`Escreva para ${side === "workshop" ? "o cliente" : "a oficina"}`} htmlFor="primeira-mensagem"><Textarea id="primeira-mensagem" name="body" required maxLength={5000} className="min-h-20" /></Field>
          </ActionForm>
        </div>
      )}
    </Card>
  );
}
