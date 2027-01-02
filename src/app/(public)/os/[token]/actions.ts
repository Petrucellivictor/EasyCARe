"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { hashToken } from "@/lib/tokens";
import { dbErrorMessage } from "@/lib/validation";
import { LINK_TOKEN } from "@/lib/walk-in";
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
