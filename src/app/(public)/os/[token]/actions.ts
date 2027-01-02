"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hashToken } from "@/lib/tokens";
import { dbErrorMessage } from "@/lib/validation";
import { CLAIM_COOKIE_KEY, CLAIM_RETURN, LINK_TOKEN } from "@/lib/walk-in";
import { notifyUsers, workshopStaff } from "@/lib/notifications/inapp";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
const answered = z.object({ order_id: z.uuid(), workshop_id: z.uuid(), number: z.number() });

/** Resposta ao orçamento por quem tem o link, sem conta. Validade, limite e o que foi visto são conferidos no banco. */
export async function answerOrder(token: string, _: State, form: FormData): Promise<State> {
  if (!LINK_TOKEN.test(token)) return { error: dbErrorMessage("LINK_CLOSED") };
  const decision = z.enum(["approve", "reject", "clarify"]).safeParse(form.get("decision"));
  if (!decision.success) return { error: "Escolha uma opção." };
  const name = String(form.get("signer") ?? "").trim();
  const note = String(form.get("note") ?? "").trim();
  const approved = decision.data === "approve" ? form.getAll("approved").map(String).filter((v) => z.uuid().safeParse(v).success) : [];
  const fieldErrors: Record<string, string> = {};
  if (name.length < 2 || name.length > 120) fieldErrors.signer = "Escreva seu nome.";
  if (note.length > 1000) fieldErrors.note = "Use até 1.000 letras.";
  if (decision.data === "clarify" && note.length < 3) fieldErrors.note = "Escreva sua dúvida.";
  if (Object.keys(fieldErrors).length) return { error: "Revise o campo destacado.", fieldErrors };
  if (decision.data === "approve" && !approved.length) return { error: "Marque ao menos um item para aprovar, ou escolha recusar todo o orçamento." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("answer_by_link", {
    p_token_hash: hashToken(token), p_approved: approved, p_decision: decision.data === "approve" ? "approved_partial" : decision.data === "reject" ? "rejected" : "clarification_requested",
    p_fingerprint: String(form.get("seen") ?? ""), p_note: note || null, p_name: name,
  });
  if (error?.message.includes("QUOTE_CHANGED")) revalidatePath(`/os/${token}`); // mostra o orçamento novo junto com o aviso
  if (error) return { error: dbErrorMessage(error.message) };
  const a = answered.safeParse(data);
  if (a.success) await notifyUsers(await workshopStaff(a.data.workshop_id), {
    kind: "service_order", link: `/app/oficina/os/${a.data.order_id}`, body: note || `Respondido pelo link, por ${name}.`,
    title: decision.data === "clarify" ? `Cliente pediu esclarecimento na OS ${a.data.number}` : decision.data === "reject" ? `Orçamento da OS ${a.data.number} recusado` : `Orçamento da OS ${a.data.number} aprovado`,
  });
  revalidatePath(`/os/${token}`);
  return { ok: decision.data === "clarify" ? "Pergunta enviada à oficina." : "Resposta registrada. A oficina foi avisada." };
}

const claimed = z.object({ created: z.boolean(), workshop_id: z.uuid(), customer_id: z.uuid() });
const DOOR = { login: "/entrar", signup: "/cadastro", mfa: "/entrar/mfa" } as const;

/**
 * Leva para entrar ou criar conta e voltar. O link fica em um cookie que só o servidor lê.
 * Vale para o site todo: depois do login o Next monta o destino dentro do pedido de /entrar, que não recebe cookie restrito a /os.
 */
export async function signInToClaim(token: string, form: FormData): Promise<void> {
  const to = z.enum(["login", "signup", "mfa"]).catch("login").parse(form.get("to"));
  if (LINK_TOKEN.test(token)) (await cookies()).set({ ...CLAIM_COOKIE_KEY, value: token, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 });
  redirect(`${DOOR[to]}?next=${encodeURIComponent(CLAIM_RETURN)}`);
}

/** Pede à oficina para passar o veículo para a própria conta. O banco confere o link, a conta e os limites. */
export async function claimVehicle(token: string, _: State, _form: FormData): Promise<State> {
  void _form;
  if (!LINK_TOKEN.test(token)) return { error: dbErrorMessage("LINK_CLOSED") };
  const auth = await getSessionAuth();
  // Sem o atalho "Entrar em outra aba" dos outros formulários: ele levaria o endereço desta página, que é o próprio link.
  if (!auth || auth.needsMfa) return { error: "Sua sessão terminou e nada foi pedido. Atualize a página e entre de novo." };
  const { data, error } = await (await createClient()).rpc("request_walk_in_claim", { p_token_hash: hashToken(token) });
  if (error) return { error: dbErrorMessage(error.message) };
  (await cookies()).delete(CLAIM_COOKIE_KEY); // já cumpriu o papel
  const c = claimed.safeParse(data);
  if (c.success && c.data.created) await notifyUsers(await workshopStaff(c.data.workshop_id, true), {
    kind: "service_order", title: "Um cliente quer levar o veículo para a própria conta", body: "Confira quem pediu antes de confirmar.", link: `/app/oficina/clientes/${c.data.customer_id}`,
  });
  revalidatePath(`/os/${token}`);
  return { ok: "Pedido enviado. A oficina foi avisada." };
}

/** Quem pediu desiste enquanto a oficina não responde. */
export async function cancelClaim(token: string, _: State, _form: FormData): Promise<State> {
  void _form;
  if (!LINK_TOKEN.test(token)) return { error: dbErrorMessage("LINK_CLOSED") };
  const auth = await getSessionAuth();
  if (!auth || auth.needsMfa) return { error: "Sua sessão terminou e nada foi mudado. Atualize a página e entre de novo." };
  const { error } = await (await createClient()).rpc("cancel_walk_in_claim", { p_token_hash: hashToken(token) });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/os/${token}`);
  return { ok: "Pedido cancelado." };
}
