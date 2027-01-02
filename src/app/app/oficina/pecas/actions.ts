"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { numberErrors, parseMoney, parseQuantity } from "@/lib/form-numbers";
import { formatQty, MOVE_KINDS } from "@/lib/parts";
import { dbErrorMessage } from "@/lib/validation";
import { canReceive, requireWorkshop } from "@/lib/workshop";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
const PATH = "/app/oficina/pecas";
const DENIED = { error: "Só responsável, gerente ou atendente altera o estoque." };
const text = (max: number) => z.string().trim().max(max, `Use até ${max} letras.`).transform((v) => v || null);

export async function savePart(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canReceive(w.wsRole)) return DENIED;
  const get = (k: string) => String(form.get(k) ?? "");
  const p = z.object({
    id: z.union([z.literal(""), z.uuid()]), name: z.string().trim().min(2, "Informe o nome da peça.").max(200, "Use até 200 letras."),
    brand: text(80), reference: text(80), location: text(60), catalog_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
  }).safeParse({ id: get("id"), name: get("name"), brand: get("brand"), reference: get("reference"), location: get("location"), catalog_id: get("catalog_id") });
  const price = parseMoney(form.get("price")), min = parseQuantity(form.get("min_quantity"), { max: 100_000, zero: true });
  const bad = numberErrors({ price, min_quantity: min });
  if (!p.success || bad) {
    const fieldErrors: Record<string, string> = { ...bad?.fieldErrors };
    if (!p.success) for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Revise os campos destacados.", fieldErrors };
  }
  const { id, ...fields } = p.data;
  const row = { ...fields, price_cents: price.value ?? 0, min_quantity: min.value ?? 0 };
  if (id) {
    const { data, error } = await w.supabase.from("workshop_parts").update(row).eq("id", id).eq("workshop_id", w.workshop.id).select("id");
    if (error) return { error: dbErrorMessage(error.message) };
    if (data.length === 0) return { error: "Peça não encontrada. Atualize a página." };
    revalidatePath(PATH, "layout");
    return { ok: "Peça salva." };
  }
  const { data, error } = await w.supabase.from("workshop_parts").insert({ ...row, workshop_id: w.workshop.id }).select("id").single();
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(PATH);
  redirect(`${PATH}/${data.id}?nova=1`);
}

/** `key` vem da página: o mesmo formulário enviado duas vezes movimenta uma só. */
export async function movePart(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canReceive(w.wsRole)) return DENIED;
  const p = z.object({ id: z.uuid(), key: z.uuid(), kind: z.enum(MOVE_KINDS) }).safeParse({ id: form.get("id"), key: form.get("key"), kind: form.get("kind") });
  if (!p.success) return { error: "Dados inválidos. Atualize a página e tente de novo." };
  const count = p.data.kind === "count";
  const quantity = parseQuantity(form.get("move_quantity"), { max: 100_000, required: "Informe a quantidade.", zero: count });
  const installed = !count || form.get("installed") === null ? { value: null }
    : parseQuantity(form.get("installed"), { max: 100_000, zero: true, required: "Informe quantas. Use 0 se nenhuma saiu." });
  const bad = numberErrors({ move_quantity: quantity, installed });
  if (bad) return bad;
  const { data, error } = await w.supabase.rpc("move_part", { p_part: p.data.id, p_kind: p.data.kind, p_quantity: quantity.value, p_key: p.data.key, p_installed: installed.value });
  if (error) {
    const message = dbErrorMessage(error.message);
    if (error.message.includes("PART_INSTALLED")) return { error: "Revise o campo destacado.", fieldErrors: { installed: message } };
    return /PART_(NOT_ENOUGH|QUANTITY)/.test(error.message) ? { error: "Revise o campo destacado.", fieldErrors: { move_quantity: message } } : { error: message };
  }
  revalidatePath(PATH, "layout");
  return { ok: `Estoque atualizado: ${formatQty(Number(data))}.` };
}

export async function togglePart(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canReceive(w.wsRole)) return DENIED;
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Peça inválida." };
  const { data, error } = await w.supabase.from("workshop_parts").update({ is_active: form.get("active") === "1" }).eq("id", id.data).eq("workshop_id", w.workshop.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (data.length === 0) return { error: "Peça não encontrada. Atualize a página." };
  revalidatePath(PATH, "layout");
  return undefined;
}

/** Peça do estoque no orçamento: nome, marca e código vêm do cadastro; quantidade, preço e item do plano, do formulário. */
export async function addStockItem(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ order: z.uuid(), part: z.uuid("Escolha a peça na lista."), catalog: z.union([z.literal(""), z.uuid()]).transform((v) => v || null) })
    .safeParse({ order: form.get("order"), part: form.get("part_id"), catalog: form.get("stock_catalog") ?? "" });
  if (!p.success) return { error: "Revise o campo destacado.", fieldErrors: { stock_part: "Escolha uma peça da lista." } };
  const quantity = parseQuantity(form.get("stock_quantity"), { max: 100_000, required: "Informe a quantidade." });
  const price = parseMoney(form.get("stock_price"), { required: "Informe o valor. Use 0 se não houver cobrança." });
  const bad = numberErrors({ stock_quantity: quantity, stock_price: price });
  if (bad) return bad;
  const [{ data: so }, { data: part }] = await Promise.all([
    w.supabase.from("service_orders").select("id").eq("id", p.data.order).eq("workshop_id", w.workshop.id).maybeSingle(),
    w.supabase.from("workshop_parts").select("name, brand, reference").eq("id", p.data.part).eq("workshop_id", w.workshop.id).maybeSingle<{ name: string; brand: string | null; reference: string | null }>(),
  ]);
  if (!so || !part) return { error: "Peça ou OS não encontrada. Atualize a página." };
  const { error } = await w.supabase.from("service_order_items").insert({
    service_order_id: so.id, kind: "part", part_id: p.data.part, description: part.name, part_brand: part.brand, part_reference: part.reference,
    catalog_id: p.data.catalog, quantity: quantity.value ?? 1, unit_price_cents: price.value,
  });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "Peça adicionada. Ela fica separada quando o cliente aprovar e sai do estoque na entrega." };
}
