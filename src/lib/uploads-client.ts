"use client";
import { requestUploads, type UploadTicket } from "@/lib/upload-actions";
import { DIRECT_UPLOAD_FROM_BYTES, MAX_UPLOAD_TOTAL_BYTES, UPLOAD_REF_FIELD } from "@/lib/upload-limits";
import { sessionMessage } from "@/lib/session-ended";
import { fileProblem } from "@/lib/workshop-links";

export interface UploadItem { name: string; size: number; sent: number; error?: string }
export interface UploadResult { /** Pronto para a server action. Ausente se algum arquivo não foi. */ form?: FormData; items: UploadItem[]; error?: string }

/** Referência já emitida para cada arquivo. Na nova tentativa o servidor diz se ele já chegou, e só o que falta é enviado. */
const known = new WeakMap<File, string>();
const AT_ONCE = 3;
const TIMEOUT_MS = 15 * 60_000;

const filesOf = (form: FormData) => [...form].filter((e): e is [string, File] => e[1] instanceof File && e[1].size > 0);
const totalOf = (files: [string, File][]) => files.reduce((sum, [, f]) => sum + f.size, 0);
/** Este formulário não cabe em uma requisição comum à hospedagem? */
export const needsDirectUpload = (form: FormData) => totalOf(filesOf(form)) >= DIRECT_UPLOAD_FROM_BYTES;

/** Envia um arquivo pela URL assinada. XMLHttpRequest porque o fetch não informa o progresso do envio. */
function put(url: string, file: File, onSent: (bytes: number) => void, signal: AbortSignal): Promise<string | null> {
  return new Promise((done) => {
    const xhr = new XMLHttpRequest();
    const stop = () => xhr.abort();
    const end = (problem: string | null) => { signal.removeEventListener("abort", stop); done(problem); };
    xhr.open("PUT", url);
    xhr.timeout = TIMEOUT_MS;
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    xhr.upload.onprogress = (e) => onSent(Math.min(file.size, e.loaded));
    xhr.onload = () => {
      // "Duplicate": a resposta de uma tentativa anterior se perdeu, mas o arquivo chegou.
      if (xhr.status < 300 || xhr.status === 409 || xhr.responseText.includes("Duplicate")) { onSent(file.size); end(null); }
      else end(xhr.status === 413 || xhr.responseText.includes("413") ? "O arquivo passa de 15 MB." : "O servidor recusou o arquivo. Tente de novo.");
    };
    xhr.onerror = () => end("A conexão caiu durante o envio.");
    xhr.ontimeout = () => end("O envio demorou demais. Tente em uma rede melhor.");
    xhr.onabort = () => end("Envio cancelado.");
    if (signal.aborted) return end("Envio cancelado.");
    signal.addEventListener("abort", stop);
    xhr.send(file);
  });
}

/**
 * Prepara o formulário para a server action. Com menos de 4 MB em arquivos, volta como veio. Acima disso, cada
 * arquivo vai direto ao Storage e o formulário leva só a referência; receiveUploads() faz a troca no servidor.
 * Não lança erro: o problema vem em `error` e em cada item, e os arquivos que já foram não vão de novo na próxima tentativa.
 */
export async function sendLargeFiles(form: FormData, onProgress: (items: UploadItem[]) => void = () => {}, signal: AbortSignal = new AbortController().signal): Promise<UploadResult> {
  const files = filesOf(form);
  if (!needsDirectUpload(form)) return { form, items: [] };
  let items: UploadItem[] = files.map(([, f]) => ({ name: f.name, size: f.size, sent: 0, error: fileProblem(f) ?? undefined }));
  const set = (i: number, patch: Partial<UploadItem>) => { items = items.map((it, k) => (k === i ? { ...it, ...patch } : it)); onProgress(items); };
  onProgress(items);
  if (items.some((i) => i.error)) return { items, error: "Troque os arquivos marcados e envie de novo." };
  if (totalOf(files) > MAX_UPLOAD_TOTAL_BYTES) return { items: [], error: "Os arquivos somam mais de 30 MB. Envie menos arquivos por vez." };

  let tickets: UploadTicket[];
  try {
    const r = await requestUploads(files.map(([, f]) => ({ mime: f.type, size: f.size, previous: known.get(f) })));
    if (!r.tickets) return { items: [], error: r.error };
    tickets = r.tickets;
  } catch (e) {
    return { items: [], error: sessionMessage(e) ?? "Sem conexão para enviar os arquivos. O que você preencheu continua aqui." };
  }
  files.forEach(([, f], i) => known.set(f, tickets[i].id));

  const queue = files.map(([, f], i) => ({ f, i, url: tickets[i].url }));
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { f, i, url } = job;
      const problem = url ? await put(url, f, (sent) => set(i, { sent }), signal) : null;
      set(i, problem ? { error: problem, sent: 0 } : { sent: f.size });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  const failed = items.filter((i) => i.error).length;
  if (failed) {
    const ok = items.length - failed;
    return { items, error: signal.aborted ? "Envio cancelado. Nada foi gravado." : `${failed === 1 ? "1 arquivo não foi enviado" : `${failed} arquivos não foram enviados`}. Nada foi gravado ainda.${ok ? " Na nova tentativa, só o que falta é enviado." : ""}` };
  }

  const out = new FormData();
  for (const [k, v] of form) if (typeof v === "string") out.append(k, v);
  files.forEach(([field, f], i) => out.append(UPLOAD_REF_FIELD, JSON.stringify({ field, id: tickets[i].id, name: f.name.slice(-255) })));
  return { form: out, items };
}
