import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { numberErrors, parseMoney, parseWhole } from "@/lib/form-numbers";
import { formatBRL } from "@/lib/format";
import type { Plan } from "@/lib/types";

export const metadata: Metadata = { title: "Planos" };

async function savePlan(planId: string, _: { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined, form: FormData) {
  "use server";
  const ctx = await requireStaff(["admin", "finance"]);
  const WHOLE = { max_vehicles: null, max_members: null, min_vehicles: 0, storage_quota_mb: 100, trial_days: 0, ai_monthly_limit: 0 };
  const whole = Object.fromEntries(Object.keys(WHOLE).map((k) => [k, parseWhole(form.get(k), { max: 100_000_000, invalid: "Valor inválido. Use só números inteiros." })]));
  const num = (k: keyof typeof WHOLE) => whole[k].value ?? WHOLE[k];
  const monthly = parseMoney(form.get("price_monthly"), { required: "Informe o preço. Use 0 para plano gratuito." });
  const yearly = parseMoney(form.get("price_yearly"), { required: "Informe o preço. Use 0 para plano gratuito." });
  const bad = numberErrors({ ...whole, price_monthly: monthly, price_yearly: yearly });
  if (bad) return bad;
  const [min, max, maxMembers] = [num("min_vehicles") ?? 0, num("max_vehicles"), num("max_members")];
  if (max != null && max < min) return { error: "O máximo de veículos precisa ser maior ou igual ao mínimo.", fieldErrors: { max_vehicles: "Menor que o mínimo." } };
  if (maxMembers === 0) return { error: "O plano precisa permitir ao menos uma pessoa.", fieldErrors: { max_members: "Informe 1 ou mais." } };
  // Atualização com o cliente do usuário: o RLS exige papel admin/finance e a alteração é auditada.
  const { error } = await ctx.supabase.from("subscription_plans").update({
    name: String(form.get("name") ?? "").trim(), description: String(form.get("description") ?? "").trim() || null,
    price_monthly_cents: monthly.value, price_yearly_cents: yearly.value,
    min_vehicles: min, max_vehicles: max, max_members: maxMembers, storage_quota_mb: num("storage_quota_mb"), trial_days: num("trial_days"), ai_monthly_limit: num("ai_monthly_limit"), is_active: form.get("is_active") === "on",
  }).eq("id", planId);
  if (error) return { error: error.message };
  revalidatePath("/admin/planos");
  return { ok: "Plano atualizado (registrado na auditoria)." };
}

export default async function PlansAdmin() {
  const ctx = await requireStaff(["admin", "finance"]);
  const { data } = await ctx.supabase.from("subscription_plans").select("*").order("sort_order");
  const brl = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  return (
    <>
      <PageHeader title="Planos e preços" description="Preços e limites validados pelo banco de dados. Limite de veículos vazio = ilimitado." />
      <Card className="divide-y divide-slate-200">
        {((data ?? []) as Plan[]).map((p) => (
          <section key={p.id} className="grid gap-x-8 gap-y-4 p-5 sm:p-6 xl:grid-cols-[220px_minmax(0,1fr)]">
            <div>
              <h2 className="text-[22px] font-bold">{p.name}</h2>
              <p className="num mt-1 text-lg font-semibold">{formatBRL(p.price_monthly_cents)} <span className="font-sans text-sm font-normal text-slate-600">por mês</span></p>
              <p className="mt-1 text-sm text-slate-600">Código <span className="num">{p.code}</span>{!p.is_active && ". Inativo, fora da contratação."}</p>
            </div>
            <ActionForm action={savePlan.bind(null, p.id)} submitLabel="Salvar plano">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Nome" htmlFor={`n-${p.id}`}><Input id={`n-${p.id}`} name="name" defaultValue={p.name} required /></Field>
                <Field label="Descrição" htmlFor={`d-${p.id}`}><Input id={`d-${p.id}`} name="description" defaultValue={p.description ?? ""} /></Field>
                <Field name="price_monthly" label="Preço mensal (R$)" htmlFor={`pm-${p.id}`}><Input id={`pm-${p.id}`} name="price_monthly" defaultValue={brl(p.price_monthly_cents)} className="num" /></Field>
                <Field name="price_yearly" label="Preço anual (R$)" htmlFor={`py-${p.id}`}><Input id={`py-${p.id}`} name="price_yearly" defaultValue={brl(p.price_yearly_cents)} className="num" /></Field>
                <Field name="min_vehicles" label="Mín. veículos" htmlFor={`mi-${p.id}`}><Input id={`mi-${p.id}`} name="min_vehicles" defaultValue={p.min_vehicles} className="num" /></Field>
                <Field name="max_vehicles" label="Máx. veículos" htmlFor={`ma-${p.id}`}><Input id={`ma-${p.id}`} name="max_vehicles" defaultValue={p.max_vehicles ?? ""} className="num" /></Field>
                <Field name="max_members" label="Máx. pessoas na conta" htmlFor={`mm-${p.id}`}><Input id={`mm-${p.id}`} name="max_members" defaultValue={p.max_members ?? ""} className="num" /></Field>
                <Field name="storage_quota_mb" label="Armazenamento (MB)" htmlFor={`s-${p.id}`}><Input id={`s-${p.id}`} name="storage_quota_mb" defaultValue={p.storage_quota_mb} className="num" /></Field>
                <Field name="trial_days" label="Dias de teste" htmlFor={`t-${p.id}`}><Input id={`t-${p.id}`} name="trial_days" defaultValue={p.trial_days} className="num" /></Field>
                <Field name="ai_monthly_limit" label="Consultas de IA por mês" htmlFor={`ai-${p.id}`}><Input id={`ai-${p.id}`} name="ai_monthly_limit" defaultValue={p.ai_monthly_limit} className="num" /></Field>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={p.is_active} className="size-5 accent-brand-500" /> Plano ativo</label>
            </ActionForm>
          </section>
        ))}
      </Card>
    </>
  );
}
