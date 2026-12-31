/**
 * Rascunho e mensagens de texto ainda não confirmadas, por pessoa e conversa. Fica só no sessionStorage (some ao
 * fechar a aba) e é apagado quando a mensagem sai, quando a pessoa sai da conta, quando a sessão termina e quando outra
 * pessoa entra na mesma aba. Com a conversa aberta, o texto continua na tela. Anexo não é guardado.
 */
export interface UnsentMessage { id: string; body: string; created_at: string }
export interface ChatDraft { text: string; unsent: UnsentMessage[] }

const PREFIX = "ec-chat:";
/** Depois de sair, a conversa ainda fica alguns instantes na tela e não pode gravar o rascunho de novo. */
const LEAVING_MS = 15_000;
let leftAt = -Infinity;

export const draftKey = (userId: string, conversationId: string) => `${PREFIX}${userId}:${conversationId}`;

const isUnsent = (m: unknown): m is UnsentMessage => typeof m === "object" && m !== null
  && "id" in m && typeof m.id === "string" && "body" in m && typeof m.body === "string"
  && "created_at" in m && typeof m.created_at === "string" && !Number.isNaN(Date.parse(m.created_at));

export function readDraft(key: string): ChatDraft | null {
  try {
    const d: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (typeof d !== "object" || d === null) return null;
    return { text: "text" in d && typeof d.text === "string" ? d.text : "", unsent: "unsent" in d && Array.isArray(d.unsent) ? d.unsent.filter(isUnsent) : [] };
  } catch { return null; }
}

export function writeDraft(key: string, draft: ChatDraft) {
  try {
    if (!draft.text && !draft.unsent.length) sessionStorage.removeItem(key);
    else if (Date.now() - leftAt > LEAVING_MS) sessionStorage.setItem(key, JSON.stringify(draft));
  } catch { /* sem armazenamento: vale só enquanto a conversa está aberta */ }
}

/** Apaga os rascunhos guardados nesta aba, menos os de `keepUserId`. */
export function forgetDrafts(keepUserId?: string) {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX) && !(keepUserId && k.startsWith(`${PREFIX}${keepUserId}:`))) sessionStorage.removeItem(k);
  } catch { /* nada guardado */ }
}

/** Ao sair: apaga tudo e segura a gravação da conversa que ainda está na tela. */
export function clearDrafts() {
  leftAt = Date.now();
  forgetDrafts();
}
