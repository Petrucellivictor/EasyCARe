"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { numberErrors, parseMoney } from "@/lib/form-numbers";
import { PAYMENT_METHODS, VOID_REASONS } from "@/lib/order-payments";
import { dbErrorMessage } from "@/lib/validation";
import { canManageWorkshop, canReceive, requireWorkshop } from "@/lib/workshop";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;

function refresh(order: string) {
  revalidatePath(`/app/oficina/os/${order}`);
  revalidatePath("/app/oficina/recebimentos");
}

/** `key` vem da página: o mesmo formulário enviado duas vezes não vira dois pagamentos. */
export async function addPayment(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canReceive(w.wsRole)) return { error: "Só responsável, gerente ou atendente registra pagamentos." };
  // Os ids dos campos levam o tipo: pagamento e devolução podem estar na mesma página.
  const field = (name: string) => `${form.get("kind") === "refund" ? "refund" : "payment"}-${name}`;
  const amount = parseMoney(form.get("amount"), { required: "Informe o valor recebido." });
  const bad = numberErrors({ [field("amount")]: amount });
  if (bad) return bad;
  const p = z.object({ order: z.uuid(), key: z.uuid(), kind: z.enum(["payment", "refund"]), method: z.enum(PAYMENT_METHODS), paid_on: z.iso.date() })
    .safeParse({ order: form.get("order"), key: form.get("key"), kind: form.get("kind"), method: form.get("method"), paid_on: form.get("paid_on") });
  if (!p.success) return p.error.issues.some((i) => i.path[0] === "paid_on") ? { error: "Informe a data.", fieldErrors: { [field("paid_on")]: "Informe a data do pagamento." } } : { error: "Dados inválidos. Atualize a página e tente de novo." };
  if (p.data.kind === "refund" && !canManageWorkshop(w.wsRole)) return { error: "Só responsável ou gerente registra devoluções." };
  const { error } = await w.supabase.rpc("add_order_payment", { p_so: p.data.order, p_amount_cents: amount.value, p_method: p.data.method, p_paid_on: p.data.paid_on, p_key: p.data.key, p_kind: p.data.kind });
  if (error) {
    const message = dbErrorMessage(error.message);
    const wrong = /PAYMENT_(OVER_BALANCE|AMOUNT)|REFUND_OVER_PAID/.test(error.message) ? "amount" : error.message.includes("PAYMENT_DATE") ? "paid_on" : null;
    return wrong ? { error: "Revise o campo destacado.", fieldErrors: { [field(wrong)]: message } } : { error: message };
  }
  refresh(p.data.order);
  return { ok: p.data.kind === "refund" ? "Devolução registrada." : "Pagamento registrado." };
}

export async function voidPayment(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) return { error: "Só responsável ou gerente anula pagamentos." };
  const p = z.object({ id: z.uuid(), order: z.uuid(), reason: z.enum(VOID_REASONS) }).safeParse({ id: form.get("id"), order: form.get("order"), reason: form.get("reason") });
  if (!p.success) return { error: "Escolha o motivo da anulação." };
  const { error } = await w.supabase.rpc("void_order_payment", { p_payment: p.data.id, p_reason: p.data.reason });
  if (error) return { error: dbErrorMessage(error.message) };
  refresh(p.data.order);
  return { ok: "Registro anulado." };
}
