import type { SupabaseClient } from "@supabase/supabase-js";
import { MessageSquare } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Textarea } from "@/components/ui/form";
import { formatDateTime } from "@/lib/format";
import { sendSoMessage } from "@/app/app/chat/actions";

interface Msg { id: string; sender_id: string; body: string | null; created_at: string; read_at: string | null }

/** Conversa da OS entre cliente e oficina. Atualiza ao enviar ou recarregar a página. */
export async function ChatPanel({ supabase, serviceOrderId, userId, otherLabel, back, closed }: {
  supabase: SupabaseClient; serviceOrderId: string; userId: string; otherLabel: string; back: string; closed?: boolean;
}) {
  const { data: conv } = await supabase.from("chat_conversations").select("id").eq("service_order_id", serviceOrderId).maybeSingle();
  // Abrir a conversa marca como lidas as mensagens do outro lado.
  if (conv) await supabase.rpc("mark_conversation_read", { p_so: serviceOrderId });
  const { data } = conv
    ? await supabase.from("chat_messages").select("id, sender_id, body, created_at, read_at").eq("conversation_id", conv.id).order("created_at").limit(300)
    : { data: [] };
  const messages = (data ?? []) as Msg[];
  return (
    <Card id="conversa" className="scroll-mt-24 p-5">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><MessageSquare className="size-5 text-brand-600" aria-hidden /> Conversa</h2>
      {messages.length === 0 ? <p className="mb-4 text-sm text-slate-500">Nenhuma mensagem ainda.</p> : (
        <ol className="mb-4 max-h-96 space-y-2 overflow-y-auto pr-1" aria-label="Mensagens">
          {messages.map((m) => {
            const mine = m.sender_id === userId;
            return (
              <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${mine ? "bg-brand-600 text-white" : "bg-slate-100 text-ink"}`}>
                  <div className={`mb-0.5 text-[11px] ${mine ? "text-white/70" : "text-slate-500"}`}>{mine ? "Você" : otherLabel} · {formatDateTime(m.created_at)}{mine && m.read_at ? " · lida" : ""}</div>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {!closed && (
        <ActionForm action={sendSoMessage} submitLabel="Enviar" pendingText="Enviando…" variant="secondary">
          <input type="hidden" name="so" value={serviceOrderId} /><input type="hidden" name="back" value={back} />
          <Field label="Mensagem" htmlFor={`msg-${serviceOrderId}`}><Textarea id={`msg-${serviceOrderId}`} name="body" required maxLength={5000} className="min-h-20" /></Field>
        </ActionForm>
      )}
    </Card>
  );
}
