import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { integrations } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { errorText } from "@/lib/job-runs";
import { sendEmail, type ChannelResult } from "./channels";

interface Retry { delivery_id: string; user_id: string; attempt: number; title: string; body: string; link: string | null; noticed_at: string }
/** `unknown`: o provedor não respondeu a tempo e o e-mail pode ter saído. */
type Outcome = ChannelResult | { status: "unknown"; error: string };

const SEND_TIMEOUT_MS = 20_000;
/** Intervalo entre envios, para não bater no limite por segundo do provedor. */
const PAUSE_MS = 500;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Tenta de novo os e-mails de alerta que falharam em execuções anteriores. Quem escolhe é `claim_email_retry`, um por
 * vez e logo antes do envio: ao parar, os outros ficam como estavam, sem gastar tentativa. Para em `until`, quando o
 * provedor recusa por limite (429) ou quando ele não responde. Sem provedor nada é reservado.
 */
export async function runEmailRetriesJob(admin: SupabaseClient, startedAt: string, until: number) {
  const out = { retried: 0, emails: 0, stopped: 0, errors: [] as string[] };
  if (!integrations.email) return out;
  for (;;) {
    if (Date.now() >= until) { out.stopped = 1; return out; }
    const { data, error } = await admin.rpc("claim_email_retry", { p_before: startedAt }).maybeSingle<Retry>();
    if (error) throw error;
    if (!data) return out;
    out.retried++;
    const r = await send(admin, data);
    const limited = "limited" in r && r.limited === true;
    const change = r.status === "unknown" ? { last_error: r.error } // continua reservado: repetir poderia duplicar
      : {
        status: r.status, last_error: r.error ?? null, provider_message_id: r.providerId ?? null, sent_at: r.status === "sent" ? new Date().toISOString() : null,
        ...(limited ? { attempts: data.attempt - 1 } : {}), // recusado sem ser processado: não conta como tentativa
      };
    const { error: saveError } = await admin.from("notification_deliveries").update(change).eq("id", data.delivery_id).eq("status", "pending");
    if (r.status === "sent") out.emails++;
    if (r.status === "failed" || r.status === "unknown") out.errors.push(`${data.delivery_id}: e-mail não confirmado na tentativa ${data.attempt}`);
    if (saveError) out.errors.push(`${data.delivery_id}: resultado do envio não foi gravado`);
    if (limited || r.status === "unknown") { out.stopped = 1; return out; }
    await wait(PAUSE_MS);
  }
}

async function send(admin: SupabaseClient, n: Retry): Promise<Outcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { data, error } = await admin.auth.admin.getUserById(n.user_id);
    if (error) return { status: "failed", error: "Endereço não pôde ser lido" };
    if (!data.user?.email) return { status: "skipped", error: "Conta sem endereço de e-mail" };
    const day = formatDate(n.noticed_at); // "vence hoje" pode ser de ontem
    return await Promise.race<Outcome>([
      sendEmail(data.user.email, `Aviso de ${day}: ${n.title}`, `${n.body}\n\nEste aviso é de ${day}. O e-mail não saiu naquele dia e foi enviado de novo.`,
        n.link ?? undefined, undefined, `aviso-${n.delivery_id}-${n.attempt}`),
      new Promise<Outcome>((r) => { timer = setTimeout(() => r({ status: "unknown", error: "O provedor não respondeu a tempo" }), SEND_TIMEOUT_MS); }),
    ]);
  } catch (e) {
    return { status: "failed", error: errorText(e) };
  } finally {
    clearTimeout(timer);
  }
}
