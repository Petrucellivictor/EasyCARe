import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { MapPin, Phone, Star } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatPlate, vehicleLabel } from "@/lib/format";
import type { Vehicle, Workshop } from "@/lib/types";
import { requestAppointment } from "../../agendamentos/actions";

export const metadata: Metadata = { title: "Oficina" };

export default async function WorkshopPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await getContext();
  const { data } = await ctx.supabase.from("workshops").select("*").eq("id", id).eq("status", "approved").maybeSingle();
  const w = data as Workshop | null;
  if (!w) notFound();
  const [{ data: services }, { data: reviews }, { data: ratings }, { data: vehicles }, { data: catalog }] = await Promise.all([
    ctx.supabase.from("workshop_services").select("id, name, description, price_from_cents, duration_minutes, catalog_id").eq("workshop_id", id).eq("is_active", true).order("name"),
    ctx.supabase.from("reviews").select("id, rating, comment, created_at").eq("workshop_id", id).eq("is_hidden", false).order("created_at", { ascending: false }).limit(20),
    ctx.supabase.rpc("workshop_ratings"),
    ctx.supabase.from("vehicles").select("id, make_name, model_name, model_year, plate, vehicle_type").eq("org_id", ctx.org.id).is("archived_at", null).order("make_name"),
    ctx.supabase.from("maintenance_catalog").select("id, name, applies_to").eq("is_active", true).order("sort_order"),
  ]);
  const r = ((ratings ?? []) as { workshop_id: string; avg_rating: number; review_count: number }[]).find((x) => x.workshop_id === id);
  const vList = (vehicles ?? []) as Pick<Vehicle, "id" | "make_name" | "model_name" | "model_year" | "plate" | "vehicle_type">[];
  const compatible = vList.filter((v) => w.vehicle_types.length === 0 || w.vehicle_types.includes(v.vehicle_type));
  const svc = (services ?? []) as { id: string; name: string; description: string | null; price_from_cents: number | null; duration_minutes: number | null; catalog_id: string | null }[];
  const cat = (catalog ?? []) as { id: string; name: string }[];

  return (
    <>
      <PageHeader eyebrow={<Link href="/app/oficinas" className="hover:underline">Oficinas</Link>} title={w.name}
        description={<span className="flex flex-wrap items-center gap-3"><span className="flex items-center gap-1"><MapPin className="size-4" aria-hidden />{[w.street && `${w.street}, ${w.number ?? "s/n"}`, w.district, w.city, w.state].filter(Boolean).join(" · ")}</span>
          <span className="num flex items-center gap-1 text-amber-600"><Star className="size-4 fill-current" aria-hidden />{r ? `${r.avg_rating} (${r.review_count} avaliações)` : "Sem avaliações"}</span></span>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            {w.description && <p className="mb-3 text-sm whitespace-pre-line">{w.description}</p>}
            <p className="text-sm text-slate-600">Atende: {w.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t]).join(", ") || "—"}</p>
            {w.specialties.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{w.specialties.map((s) => <span key={s} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-800">{s}</span>)}</div>}
            {w.phone && <p className="mt-3 flex items-center gap-1.5 text-sm"><Phone className="size-4" aria-hidden /><a href={`tel:${w.phone}`} className="num text-brand-700 underline">{w.phone}</a></p>}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Serviços</h2>
            {svc.length === 0 ? <p className="text-sm text-slate-500">A oficina ainda não publicou a lista de serviços.</p> : (
              <ul className="divide-y divide-slate-200 text-sm">
                {svc.map((s) => <li key={s.id} className="flex justify-between gap-3 py-2.5"><div><div className="font-medium">{s.name}</div>{s.description && <div className="text-xs text-slate-500">{s.description}</div>}</div>
                  <div className="num shrink-0 text-right">{s.price_from_cents != null ? `a partir de ${formatBRL(s.price_from_cents)}` : "sob orçamento"}</div></li>)}
              </ul>
            )}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Avaliações de clientes</h2>
            {(reviews ?? []).length === 0 ? <p className="text-sm text-slate-500">Ainda sem avaliações. Só quem teve o veículo entregue pela oficina pode avaliar.</p> : (
              <ul className="space-y-3 text-sm">
                {((reviews ?? []) as { id: string; rating: number; comment: string | null; created_at: string }[]).map((rv) => (
                  <li key={rv.id}><span className="text-amber-600" aria-label={`${rv.rating} de 5 estrelas`}>{"★".repeat(rv.rating)}{"☆".repeat(5 - rv.rating)}</span> <span className="num text-xs text-slate-500">{formatDate(rv.created_at)}</span>{rv.comment && <p className="mt-0.5">{rv.comment}</p>}</li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card className="h-fit p-5">
          <h2 className="mb-3 font-semibold">Pedir agendamento</h2>
          {!canManage(ctx.role) ? <Notice tone="info">Peça a um titular, administrador ou gestor da conta para agendar.</Notice>
            : compatible.length === 0 ? <Notice tone="info">{vList.length === 0 ? "Cadastre um veículo para agendar." : "Esta oficina não atende os tipos de veículo da sua garagem."}</Notice> : (
            <ActionForm action={requestAppointment} submitLabel="Enviar pedido" pendingText="Enviando…">
              <input type="hidden" name="workshop_id" value={w.id} />
              <Field label="Veículo" htmlFor="vehicle_id" required>
                <Select id="vehicle_id" name="vehicle_id" required defaultValue={compatible.length === 1 ? compatible[0].id : ""}>
                  <option value="" disabled>Selecione</option>
                  {compatible.map((v) => <option key={v.id} value={v.id}>{vehicleLabel(v)} · {formatPlate(v.plate)}</option>)}
                </Select>
              </Field>
              <Field label="Data e horário desejados" htmlFor="requested_start" hint="Horário de Brasília. A oficina confirma ou propõe outro." required><Input id="requested_start" name="requested_start" type="datetime-local" required /></Field>
              <details className="text-sm"><summary className="cursor-pointer font-medium text-brand-700">Serviços desejados (opcional)</summary>
                <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">{cat.map((c) => <label key={c.id} className="flex items-center gap-2"><input type="checkbox" name="catalog_ids" value={c.id} className="size-4" />{c.name}</label>)}</div>
              </details>
              <Field label="Descreva o que precisa" htmlFor="description"><Textarea id="description" name="description" placeholder="Ex.: barulho ao frear, revisão dos 40 mil km…" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Seu nome" htmlFor="contact_name" required><Input id="contact_name" name="contact_name" defaultValue={ctx.profile?.full_name ?? ""} required /></Field>
                <Field label="Telefone" htmlFor="contact_phone"><Input id="contact_phone" name="contact_phone" type="tel" defaultValue={ctx.profile?.phone ?? ""} /></Field>
              </div>
              <fieldset className="rounded-xl bg-slate-50 p-3 text-sm">
                <legend className="sr-only">Privacidade</legend>
                <p className="mb-2">Ao enviar, a oficina poderá ver os <strong>dados básicos</strong> deste veículo (modelo, placa, km) por {90} dias. Você pode revogar em Agendamentos e OS.</p>
                <label className="flex items-start gap-2"><input type="checkbox" name="share_history" className="mt-0.5 size-4" /> Compartilhar também o histórico de manutenção</label>
              </fieldset>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
