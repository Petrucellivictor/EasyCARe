import "server-only";
import { Resend } from "resend";
import { sendNotification, setVapidDetails } from "web-push";
import { env, integrations, serverEnv } from "@/lib/env";
import { isPushEndpoint } from "./push-hosts";

export type ChannelResult = { status: "sent" | "failed" | "skipped"; error?: string; providerId?: string; gone?: boolean; /** O provedor recusou por limite de envios (429). */ limited?: boolean };

/**
 * E-mail transacional via Resend. Sem RESEND_API_KEY/EMAIL_FROM → "skipped".
 * Com `key`, uma falha sem resposta clara (rede, 5xx) é repetida na hora com a mesma chave: se o primeiro pedido tiver
 * saído, o Resend devolve o mesmo envio em vez de mandar outro.
 */
export async function sendEmail(to: string, subject: string, text: string, link?: string, footer = "Você recebe este e-mail porque ativou alertas por e-mail. Ajuste em Configurações › Notificações.", key?: string): Promise<ChannelResult> {
  if (!integrations.email) return { status: "skipped", error: "E-mail não configurado (RESEND_API_KEY, EMAIL_FROM)" };
  const resend = new Resend(serverEnv.resendApiKey);
  const url = link ? new URL(link, env.appUrl).toString() : env.appUrl;
  const html = `<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
  <p style="font-size:13px;color:#0e1a2b;font-weight:700;letter-spacing:.04em">EASYCARE · MANUTENÇÃO PREVENTIVA</p>
  <h1 style="font-size:20px">${escapeHtml(subject)}</h1>
  <p style="font-size:15px;line-height:1.5;white-space:pre-line">${escapeHtml(text)}</p>
  <p><a href="${url}" style="background:#0e1a2b;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none">Abrir no EasyCARe</a></p>
  <p style="font-size:12px;color:#64748b">${escapeHtml(footer)}</p></div>`;
  const send = () => resend.emails.send({ from: serverEnv.emailFrom!, to, subject, text: `${text}\n\n${url}`, html }, key ? { idempotencyKey: key } : undefined);
  let { data, error } = await send();
  if (key && error && (error.statusCode == null || error.statusCode >= 500)) ({ data, error } = await send());
  if (error) return { status: "failed", error: error.message, ...(error.statusCode === 429 ? { limited: true } : {}) };
  return { status: "sent", providerId: data?.id };
}

/** Web Push (VAPID). Sem chaves → "skipped". */
export async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, payload: { title: string; body: string; link?: string }): Promise<ChannelResult> {
  if (!integrations.push) return { status: "skipped", error: "Push não configurado (VAPID)" };
  // A inscrição pode ter entrado direto pela API do banco: confere de novo antes de chamar o endereço.
  if (!isPushEndpoint(sub.endpoint)) return { status: "failed", error: "Endereço de push fora dos serviços oficiais", gone: true };
  setVapidDetails(serverEnv.vapidSubject!, env.vapidPublicKey!, serverEnv.vapidPrivateKey!);
  try {
    await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 86_400 });
    return { status: "sent" };
  } catch (e: unknown) {
    const code = typeof e === "object" && e && "statusCode" in e ? Number((e as { statusCode: unknown }).statusCode) : 0;
    return { status: "failed", error: e instanceof Error ? e.message : String(e), gone: code === 404 || code === 410 };
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
