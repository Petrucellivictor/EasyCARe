"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { AlertCircle, ArrowDown, Check, CheckCheck, Clock, FileText, Loader2, Paperclip, ReceiptText, SendHorizontal, X } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { markChatRead, sendChatMessage, shareQuote } from "@/app/app/chat/actions";
import { draftKey, forgetDrafts, readDraft, writeDraft } from "@/lib/chat-draft";
import { chatDay, chatDayLabel, chatTime, mergeMessages, parseQuoteMeta, type ChatMessage, type ChatSide } from "@/lib/chat";
import { formatBRL } from "@/lib/format";
import { needOfMessage, sessionMessage, sessionNeed } from "@/lib/session-ended";
import { sendLargeFiles } from "@/lib/uploads-client";
import { fileProblem, PHOTO_ACCEPT, workshopFileHref } from "@/lib/workshop-links";
import { ErrorText } from "@/components/ui/form";
import { shrinkImage } from "@/components/workshop/image-tools";

type Connection = "connecting" | "live" | "polling" | "offline";
const POLL_MS = 6000;
const CONNECTION: Record<Connection, { label: string; dot: string }> = {
  connecting: { label: "Conectando", dot: "bg-slate-400" },
  live: { label: "Ao vivo", dot: "bg-status-ok" },
  polling: { label: "Sem conexão ao vivo. Atualizando a cada 6 s", dot: "bg-status-soon" },
  offline: { label: "Sem internet. O que você escreveu continua aqui", dot: "bg-status-overdue" },
};

/**
 * Conversa em tempo real. O Supabase Realtime entrega as mudanças já filtradas
 * pelo RLS; se o canal cair, a tela passa a consultar em intervalos e avisa.
 * O canal pode levar segundos para notar a queda, então "Ao vivo" também depende da última consulta ter chegado.
 */
export function ChatThread({ conversationId, side, userId, otherLabel, initial, names, closed, readOnly, quoteSoId, className = "" }: {
  conversationId: string; side: ChatSide; userId: string; otherLabel: string; initial: ChatMessage[]; names: Record<string, string>;
  closed?: boolean; /** Motivo de a pessoa só ler esta conversa. */ readOnly?: string; quoteSoId?: string | null; className?: string;
}) {
  const [messages, setMessages] = useState(initial);
  const [channelState, setConn] = useState<Exclude<Connection, "offline">>("connecting");
  const [online, setOnline] = useState(true);
  const conn: Connection = online ? channelState : "offline";
  /** Sessão encerrada, ou outra pessoa entrou por outra aba: o texto fica na tela, mas não é guardado no navegador. */
  const [ended, setEnded] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [older, setOlder] = useState<"idle" | "loading" | "none">(initial.length < 60 ? "none" : "idle");
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [sharing, setSharing] = useState(false);
  const [away, setAway] = useState(false);
  const files = useRef(new Map<string, File>());
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const stick = useRef(true);

  /** Só a notícia mais nova sobre a rede vale: uma resposta pedida antes da queda não pode dizer que há internet. */
  const news = useRef(0);
  const pull = useCallback(async () => {
    const mine = ++news.current;
    const tell = (on: boolean) => { if (mine === news.current) setOnline(on); };
    if (!navigator.onLine) { tell(false); return; }
    let res: Response;
    try {
      res = await fetch(`/app/chat/mensagens?c=${conversationId}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    } catch { tell(false); return; } // tenta de novo no próximo ciclo
    tell(true);
    if (res.redirected || res.status === 401 || res.status === 403) { setEnded(true); return; } // o envio mostra a mensagem
    if (!res.ok) return;
    try {
      const { user, messages: fresh } = (await res.json()) as { user: string; messages: ChatMessage[] };
      setEnded(user !== userId);
      if (user === userId) setMessages((cur) => mergeMessages(cur, fresh));
    } catch { /* resposta cortada: o próximo ciclo busca de novo */ }
  }, [conversationId, userId]);

  // Canal em tempo real
  useEffect(() => {
    const supabase = createBrowserSupabase();
    let alive = true;
    const channel = supabase.channel(`conversa:${conversationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        const row = payload.new as ChatMessage;
        if (!row?.id) return;
        // Foto chega sem o endereço da miniatura: busca no servidor.
        if (row.kind === "image" && payload.eventType === "INSERT") void pull();
        else setMessages((cur) => mergeMessages(cur, [row]));
      })
      .on("system", {}, (p: { extension?: string; status?: string }) => {
        if (!alive || p.extension !== "postgres_changes") return;
        setConn(p.status === "ok" ? "live" : "polling");
        if (p.status === "ok") void pull(); // o que chegou enquanto o canal abria
      });
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      channel.subscribe((status) => {
        if (!alive || status === "SUBSCRIBED") return;
        setConn("polling");
        void pull(); // foi só o canal ou acabou a internet?
      });
    });
    const slow = setTimeout(() => setConn((c) => (c === "connecting" ? "polling" : c)), 8000);
    return () => { alive = false; clearTimeout(slow); void supabase.removeChannel(channel); };
  }, [conversationId, pull]);

  // Reserva: consulta periódica enquanto o canal não está de pé, e ao voltar para a aba.
  useEffect(() => {
    if (conn === "live") return;
    const t = setInterval(() => void pull(), POLL_MS);
    return () => clearInterval(t);
  }, [conn, pull]);
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") void pull(); };
    document.addEventListener("visibilitychange", back);
    const lost = () => { news.current++; setOnline(false); };
    window.addEventListener("online", back);
    window.addEventListener("offline", lost);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); window.removeEventListener("offline", lost); };
  }, [pull]);

  // Rascunho: volta depois de recarregar ou de abrir outra tela.
  const draft = draftKey(userId, conversationId);
  const restored = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => {
      const saved = readDraft(draft);
      restored.current = true;
      if (!saved) return;
      setText((cur) => cur || saved.text);
      const failed = saved.unsent.map((m): ChatMessage => ({
        ...m, sender_id: userId, sender_side: side, kind: "text", attachment_path: null, attachment_name: null, attachment_mime: null, meta: {}, read_at: null, local: "failed",
      }));
      setMessages((cur) => mergeMessages(cur, failed));
    });
    return () => clearTimeout(t);
  }, [draft, side, userId]);
  useEffect(() => {
    if (ended) { forgetDrafts(); return; }
    if (!restored.current) return;
    writeDraft(draft, { text, unsent: messages.flatMap((m) => (m.local && m.kind === "text" && m.body ? [{ id: m.id, body: m.body, created_at: m.created_at }] : [])) });
  }, [draft, text, messages, ended]);

  // Leitura: só quando a conversa está de fato na tela.
  const unread = messages.some((m) => !m.read_at && m.sender_side !== side && m.sender_side !== "system");
  useEffect(() => {
    if (!unread || !online) return;
    const el = list.current;
    if (!el) return;
    let done = false;
    const mark = () => {
      if (done || document.visibilityState !== "visible") return;
      done = true;
      void markChatRead(conversationId, side).catch(() => undefined); // sem sessão ou sem rede: marca na próxima vez
    };
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) mark(); }, { threshold: 0.2 });
    io.observe(el);
    const vis = () => { io.unobserve(el); io.observe(el); };
    document.addEventListener("visibilitychange", vis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, [unread, online, conversationId, side, messages.length]);

  // Rolagem: acompanha o fim, a não ser que a pessoa esteja lendo mensagens antigas.
  const lastId = messages.at(-1)?.id;
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastId]);
  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAway(!stick.current);
  };
  const toEnd = () => { stick.current = true; setAway(false); list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); };

  async function deliver(msg: ChatMessage) {
    const fd = new FormData();
    fd.set("id", msg.id); fd.set("conversation", conversationId); fd.set("side", side); fd.set("body", msg.body ?? "");
    const f = files.current.get(msg.id);
    if (f) fd.set("file", f);
    let res: Awaited<ReturnType<typeof sendChatMessage>>;
    const sent = await sendLargeFiles(fd, ([it]) => { if (it) setProgress((cur) => ({ ...cur, [msg.id]: Math.floor((it.sent / it.size) * 100) })); });
    if (!sent.form) res = { error: sent.items[0]?.error ?? sent.error ?? "Arquivo não enviado." };
    else try { res = await sendChatMessage(sent.form); } catch (e) { if (sessionNeed(e)) setEnded(true); res = { error: sessionMessage(e) ?? "Sem conexão." }; void pull(); }
    if (res.message) {
      const sent = res.message;
      setEnded(sent.sender_id !== userId);
      files.current.delete(msg.id);
      setMessages((cur) => mergeMessages(cur.filter((m) => m.id !== msg.id || !m.local), [sent]));
    } else {
      setMessages((cur) => cur.map((m) => (m.id === msg.id && m.local ? { ...m, local: "failed", localError: res.error } : m)));
    }
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body && !file) return;
    const picked = file;
    const image = picked?.type.startsWith("image/") ?? false;
    const msg: ChatMessage = {
      id: crypto.randomUUID(), sender_id: userId, sender_side: side, kind: picked ? (image ? "image" : "document") : "text", body: body || null,
      attachment_path: null, attachment_name: picked?.name ?? null, attachment_mime: picked?.type ?? null, meta: {},
      created_at: new Date().toISOString(), read_at: null, url: picked && image ? URL.createObjectURL(picked) : null, local: "sending",
    };
    setText(""); setFile(null); setError(null);
    if (picker.current) picker.current.value = "";
    stick.current = true;
    setMessages((cur) => mergeMessages(cur, [msg]));
    input.current?.focus();
    if (picked) files.current.set(msg.id, await shrinkImage(picked));
    await deliver(msg);
  }
  const retry = (m: ChatMessage) => {
    const again: ChatMessage = { ...m, local: "sending", localError: undefined, created_at: new Date().toISOString() };
    setMessages((cur) => cur.map((x) => (x.id === m.id ? again : x)));
    void deliver(again);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter envia no computador; no celular o teclado quebra linha.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); void submit(); }
  };
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const invalid = fileProblem(f);
    setError(invalid);
    setFile(invalid ? null : f);
  };
  async function loadOlder() {
    const first = messages.find((m) => !m.local);
    if (!first) return;
    setOlder("loading");
    try {
      const res = await fetch(`/app/chat/mensagens?c=${conversationId}&antes=${encodeURIComponent(first.created_at)}`, { cache: "no-store" });
      const { messages: page } = (await res.json()) as { messages: ChatMessage[] };
      const el = list.current;
      const before = el?.scrollHeight ?? 0;
      setMessages((cur) => mergeMessages(cur, page ?? []));
      requestAnimationFrame(() => { if (el) el.scrollTop += el.scrollHeight - before; });
      setOlder((page ?? []).length < 60 ? "none" : "idle");
    } catch { setOlder("idle"); }
  }
  async function sendQuote() {
    if (!quoteSoId) return;
    setSharing(true); setError(null);
    const res = await shareQuote(quoteSoId).catch((e: unknown) => ({ error: sessionMessage(e) ?? "Sem conexão. Tente de novo.", message: undefined }));
    setSharing(false);
    if (res.message) { const m = res.message; stick.current = true; setMessages((cur) => mergeMessages(cur, [m])); }
    else setError(res.error ?? "Não foi possível enviar o orçamento.");
  }

  const today = chatDay(new Date().toISOString());
  const rows = useMemo(() => messages.map((m, i) => ({ m, day: chatDay(m.created_at), first: i === 0 || chatDay(messages[i - 1].created_at) !== chatDay(m.created_at), chained: i > 0 && messages[i - 1].sender_id === m.sender_id && messages[i - 1].sender_side === m.sender_side && Date.parse(m.created_at) - Date.parse(messages[i - 1].created_at) < 300_000 })), [messages]);
  const lastMine = messages.findLast((m) => m.sender_side === side);
  const c = CONNECTION[conn];

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2 text-[13px] text-slate-500" role="status" aria-live="polite" data-connection={conn}>
        <span aria-hidden className={`size-2 rounded-full ${c.dot}`} /> {c.label}
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={list} onScroll={onScroll} tabIndex={0} role="log" aria-label="Mensagens" className="h-full overflow-y-auto overscroll-contain bg-slate-50/60 px-3 py-4 focus-visible:outline-offset-[-2px] sm:px-5">
          {older !== "none" && (
            <div className="mb-4 text-center">
              <button type="button" onClick={() => void loadOlder()} disabled={older === "loading"} className="min-h-11 rounded-full bg-panel px-4 text-sm font-semibold text-brand-700 ring-1 ring-slate-200">
                {older === "loading" ? "Carregando…" : "Ver mensagens anteriores"}
              </button>
            </div>
          )}
          {messages.length === 0 && (
            <div className="grid h-full place-items-center text-center text-sm text-slate-500">
              <p className="max-w-xs">Nenhuma mensagem ainda. {side === "workshop" ? "Combine com o cliente a chegada do veículo ou tire dúvidas do pedido." : "Tire dúvidas, mande fotos do problema ou combine a entrega do veículo."}</p>
            </div>
          )}
          <ol>
            {rows.map(({ m, day, first, chained }) => (
              <li key={m.id}>
                {first && <div className="my-3 text-center text-[13px] font-semibold text-slate-500">{chatDayLabel(day, today)}</div>}
                <Bubble m={m} progress={progress[m.id]} side={side} chained={chained && !first} userId={userId} otherLabel={otherLabel} names={names} onRetry={() => retry(m)} onImageLoad={() => { if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight; }} />
              </li>
            ))}
          </ol>
          {lastMine?.read_at && messages.at(-1)?.id === lastMine.id && <p className="mt-1 pr-1 text-right text-[11px] text-slate-500">Lida às {chatTime(lastMine.read_at)}</p>}
        </div>
        {away && (
          <button type="button" onClick={toEnd} aria-label="Ir para a última mensagem" className="absolute right-4 bottom-3 grid size-11 place-items-center rounded-full bg-panel text-ink shadow-lg ring-1 ring-slate-200"><ArrowDown className="size-5" /></button>
        )}
      </div>

      {readOnly && !closed ? (
        <p className="border-t border-slate-200 px-4 py-4 text-center text-sm text-slate-600">{readOnly}</p>
      ) : closed ? (
        <p className="border-t border-slate-200 px-4 py-4 text-center text-sm text-slate-500">Atendimento cancelado. As mensagens ficam guardadas, mas não é possível responder.</p>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="border-t border-slate-200 bg-panel p-3">
          {error && <p role="alert" className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-900"><ErrorText message={error} /></p>}
          {file && (
            <div className="mb-2 flex items-center gap-2 rounded-xl bg-brand-50 py-1 pr-1 pl-3 text-sm">
              {file.type.startsWith("image/") ? <Paperclip className="size-4 shrink-0" aria-hidden /> : <FileText className="size-4 shrink-0" aria-hidden />}
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <button type="button" aria-label="Remover anexo" onClick={() => { setFile(null); if (picker.current) picker.current.value = ""; }} className="grid size-11 place-items-center rounded-xl hover:bg-slate-100"><X className="size-4" /></button>
            </div>
          )}
          {/* Com letra grande, o campo ocupa a linha inteira e os botões vão para baixo dele. */}
          <div className="@container"><div className="flex items-end gap-1.5 @max-[15rem]:flex-wrap">
            <input ref={picker} id={`anexo-${conversationId}`} type="file" accept={`${PHOTO_ACCEPT},application/pdf`} onChange={onPick} className="peer sr-only" />
            <label htmlFor={`anexo-${conversationId}`} title="Anexar foto ou PDF" className="grid size-12 shrink-0 @max-[15rem]:min-w-0 @max-[15rem]:flex-1 cursor-pointer place-items-center rounded-[10px] text-slate-600 hover:bg-slate-100 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-500">
              <Paperclip className="size-5" aria-hidden /><span className="sr-only">Anexar foto ou PDF</span>
            </label>
            {quoteSoId && (
              <button type="button" onClick={() => void sendQuote()} disabled={sharing} title="Enviar orçamento da OS" aria-label="Enviar orçamento da OS na conversa" className="grid size-12 shrink-0 @max-[15rem]:min-w-0 @max-[15rem]:flex-1 place-items-center rounded-[10px] text-slate-600 hover:bg-slate-100 disabled:opacity-50">
                {sharing ? <Loader2 className="size-5 animate-spin" /> : <ReceiptText className="size-5" />}
              </button>
            )}
            <label htmlFor={`texto-${conversationId}`} className="sr-only">Mensagem</label>
            <textarea ref={input} id={`texto-${conversationId}`} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} rows={1} maxLength={5000} placeholder="Escreva uma mensagem"
              className="field-sizing-content max-h-36 min-h-12 min-w-0 flex-1 @max-[15rem]:order-first @max-[15rem]:max-h-60 @max-[15rem]:basis-full resize-none rounded-[10px] bg-slate-50 px-3.5 py-3 text-base text-ink ring-1 ring-slate-200 ring-inset placeholder:text-slate-500 focus:ring-2 focus:ring-brand-500 focus:outline-none sm:text-sm" />
            <button type="submit" disabled={!text.trim() && !file} aria-label="Enviar" className="grid size-12 shrink-0 @max-[15rem]:min-w-0 @max-[15rem]:flex-1 place-items-center rounded-[10px] bg-accent-500 text-brand-950 transition active:scale-95 disabled:bg-slate-100 disabled:text-slate-400"><SendHorizontal className="size-5" /></button>
          </div></div>
        </form>
      )}
    </div>
  );
}

function Bubble({ m, progress, side, chained, userId, otherLabel, names, onRetry, onImageLoad }: {
  m: ChatMessage; progress?: number; side: ChatSide; chained: boolean; userId: string; otherLabel: string; names: Record<string, string>; onRetry: () => void; onImageLoad: () => void;
}) {
  if (m.kind === "system") return <p className="mx-auto my-3 w-fit max-w-[90%] rounded-full bg-brand-50 px-3.5 py-1.5 text-center text-[13px] text-slate-700">{m.body} <span className="num text-slate-500">{chatTime(m.created_at)}</span></p>;
  const mine = m.sender_side === side;
  const name = m.sender_id && names[m.sender_id];
  const who = mine ? (m.sender_id === userId ? null : name ?? "Equipe") : name && !otherLabel.startsWith(name) ? `${name} · ${otherLabel}` : otherLabel;
  const quote = m.kind === "quote" ? parseQuoteMeta(m.meta) : null;
  const soft = mine ? "text-white/75" : "text-slate-500";
  return (
    <div className={`flex flex-col ${mine ? "items-end" : "items-start"} ${chained ? "mt-1" : "mt-3"}`}>
      {!chained && who && <span className="mb-1 px-1 text-[13px] font-semibold text-slate-500">{who}</span>}
      <div className={`max-w-[86%] overflow-hidden text-sm sm:max-w-[70%] ${mine ? "rounded-xl rounded-br-md bg-brand-600 text-white" : "rounded-xl rounded-bl-md bg-panel text-ink ring-1 ring-slate-200"} ${m.local === "sending" ? "opacity-70" : ""}`}>
        {m.kind === "image" && (m.url
          ? <a href={m.attachment_path ? workshopFileHref(m.attachment_path) : m.url} target="_blank" rel="noreferrer" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL */}
              <img src={m.url} alt={m.body || m.attachment_name || "Foto enviada na conversa"} onLoad={onImageLoad} className="max-h-72 w-full min-w-40 object-cover" />
            </a>
          : m.attachment_path && <a href={workshopFileHref(m.attachment_path)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center px-3.5 pt-2 underline">Abrir foto</a>)}
        {m.kind === "document" && (
          <a href={m.attachment_path ? workshopFileHref(m.attachment_path) : undefined} target="_blank" rel="noreferrer" className={`flex min-h-14 items-center gap-3 px-3.5 py-2.5 ${mine ? "hover:bg-white/10" : "hover:bg-slate-50"}`}>
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${mine ? "bg-white/15" : "bg-brand-50 text-brand-700"}`}><FileText className="size-5" aria-hidden /></span>
            <span className="min-w-0"><span className="block truncate font-semibold">{m.attachment_name ?? "Arquivo"}</span><span className={`text-[13px] ${soft}`}>PDF, toque para abrir</span></span>
          </a>
        )}
        {quote && (
          <div className="w-60 max-w-full p-3.5">
            <div className={`flex items-center gap-1.5 text-[13px] font-semibold ${soft}`}><ReceiptText className="size-4 shrink-0" aria-hidden /><span className="min-w-0">Orçamento da OS <span className="num">{quote.number}</span></span></div>
            {/* Espaço comum depois do "R$": com letra grande, o valor desce inteiro para a outra linha. */}
            <div className="@container mt-1.5"><div className="num text-[length:min(1.5rem,16cqw)] leading-none font-semibold wrap-anywhere">{formatBRL(quote.total_cents).replace(/\s/g, " ")}</div></div>
            <p className={`mt-1.5 text-[13px] ${soft}`}>{quote.items} {quote.items === 1 ? "item" : "itens"}{quote.pending > 0 && `, ${quote.pending} para aprovar`}, no momento do envio.</p>
            <Link href={side === "workshop" ? `/app/oficina/os/${quote.service_order_id}` : `/app/agendamentos/os/${quote.service_order_id}`}
              className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-accent-500 px-4 py-2 text-center font-bold text-brand-950 hover:brightness-105">{side === "workshop" ? "Abrir a OS" : "Ver orçamento"}</Link>
          </div>
        )}
        {m.body && m.kind !== "quote" && <p className="px-3.5 pt-2 break-words whitespace-pre-wrap">{m.body}</p>}
        <div className={`flex items-center justify-end gap-1 px-3 pt-0.5 pb-1.5 text-[11px] ${soft}`}>
          <span className="num">{chatTime(m.created_at)}</span>
          {m.local === "sending" && progress != null && <span className="num">{progress}%</span>}
          {mine && (m.local === "sending" ? <Clock className="size-3.5" aria-label="Enviando" /> : m.local === "failed" ? null
            : m.read_at ? <CheckCheck className="size-4 text-[#7cc4f5]" aria-label="Lida" /> : <Check className="size-4" aria-label="Enviada" />)}
        </div>
      </div>
      {m.local === "failed" && (
        <button type="button" onClick={onRetry} className="mt-1 flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-status-overdue-ink"><AlertCircle className="size-4" aria-hidden /> {m.localError && !needOfMessage(m.localError) ? m.localError : "Não enviada."} Tentar de novo</button>
      )}
      {m.local === "failed" && m.localError && needOfMessage(m.localError) && <p className="text-[13px] text-status-overdue-ink"><ErrorText message={m.localError} /></p>}
    </div>
  );
}
