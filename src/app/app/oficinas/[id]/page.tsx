import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { BadgeCheck, MapPin, Navigation, Phone, Star } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { Card, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { catalogAppliesTo, catalogInUse } from "@/lib/maintenance/service";
import { fetchAll } from "@/lib/paginate";
import { AppointmentForm, type FormService } from "@/components/workshop/AppointmentForm";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, todayIso, vehicleLabel } from "@/lib/format";
import type { CatalogItem, Vehicle, Workshop } from "@/lib/types";
import { workshopFileHref } from "@/lib/workshop-links";
import { workshopFileLinks } from "@/lib/workshop-files";
import { hasOpeningHours, minutesLabel, openStatus, periodsLabel, todayWeekday, WEEKDAYS } from "@/lib/workshop-hours";
import { routeLinks } from "@/lib/workshop-map";

import { vehicleIdText } from "@/lib/usage";

export const metadata: Metadata = { title: "Oficina" };

interface Review { id: string; rating: number; comment: string | null; created_at: string }

export default async function WorkshopPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await getContext();
  const { data } = await ctx.supabase.from("workshops").select("*").eq("id", id).eq("status", "approved").maybeSingle();
  const w = data as Workshop | null;
  if (!w) notFound();
  const [{ data: services }, rv, { data: vehicles }, { data: catalog }, { data: gallery }] = await Promise.all([
    ctx.supabase.from("workshop_services").select("id, name, description, price_from_cents, duration_minutes").eq("workshop_id", id).eq("is_active", true).order("name"),
    fetchAll<Review>((from, to) => ctx.supabase.from("reviews").select("id, rating, comment, created_at", { count: "exact" })
      .eq("workshop_id", id).eq("is_hidden", false).order("created_at", { ascending: false }).order("id").range(from, to)),
    ctx.supabase.from("vehicles").select("id, make_name, model_name, model_year, plate, hull_registration, vehicle_type, fuel").eq("org_id", ctx.org.id).is("archived_at", null).order("make_name"),
    ctx.supabase.from("maintenance_catalog").select("id, name, applies_to, energy").eq("is_active", true).order("sort_order"),
    ctx.supabase.from("workshop_photos").select("path").eq("workshop_id", id).order("created_at"),
  ]);
  const avg = rv.length ? rv.reduce((n, x) => n + x.rating, 0) / rv.length : null;
  const vList = (vehicles ?? []) as Pick<Vehicle, "id" | "make_name" | "model_name" | "model_year" | "plate" | "hull_registration" | "vehicle_type" | "fuel">[];
  const compatible = vList.filter((v) => w.vehicle_types.length === 0 || w.vehicle_types.includes(v.vehicle_type));
  const items = (catalog ?? []) as Pick<CatalogItem, "id" | "name" | "applies_to" | "energy">[];
  const inUse = canManage(ctx.role) ? await catalogInUse(ctx.supabase, compatible.map((v) => v.id)) : null;
  const svc = (services ?? []) as (FormService & { description: string | null })[];
  const photos = ((gallery ?? []) as { path: string }[]).map((p) => p.path);
  const urls = await workshopFileLinks(ctx.supabase, photos);
  const st = openStatus(w.opening_hours);
  const routes = routeLinks(w);
  const configured = hasOpeningHours(w.opening_hours);
  const today = todayWeekday();
  const address = [w.street && `${w.street}, ${w.number ?? "s/n"}`, w.district, w.city, w.state].filter(Boolean).join(", ");

  return (
    <>
      <PageHeader eyebrow={<Link href="/app/oficinas" className="hover:underline">Oficinas</Link>} title={w.name}
        description={<span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="flex items-center gap-1.5"><Star className={`size-4 ${avg ? "fill-amber-400 text-amber-400" : ""}`} aria-hidden />{avg ? <><strong className="num text-ink">{avg.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</strong> em {rv.length} {rv.length === 1 ? "avaliação" : "avaliações"}</> : "Sem avaliações"}</span>
          {st && <span className={`font-semibold ${st.open ? "text-status-ok-ink" : ""}`}>{st.label}</span>}</span>}
        actions={<a href="#agendar" className={buttonClass("accent", "lg:hidden")}>Pedir horário</a>} />

      {photos.length > 0 && (
        <ul className="mb-6 flex snap-x gap-3 overflow-x-auto pb-1" aria-label={`Fotos de ${w.name}`}>
          {photos.map((p, i) => urls.has(p) && (
            <li key={p} className="shrink-0 snap-start"><a href={workshopFileHref(p)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL */}
              <img src={urls.get(p)} alt={`Foto ${i + 1} de ${photos.length} da oficina`} className="h-44 w-auto max-w-[80vw] object-cover sm:h-56" /></a></li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-bold">Sobre a oficina</h2>
            {w.description && <p className="mb-3 text-sm whitespace-pre-line">{w.description}</p>}
            <p className="text-sm text-slate-600">Atende {w.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t].toLowerCase()).join(", ") || "tipos de veículo não informados"}.</p>
            {w.specialties.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{w.specialties.map((s) => <span key={s} className="rounded-full bg-brand-50 px-2.5 py-1 text-[13px] text-brand-800">{s}</span>)}</div>}
            {w.certifications.length > 0 && (
              <div className="mt-4 border-t border-slate-200 pt-4"><h3 className="mb-2 text-sm font-bold">Certificações</h3>
                <ul className="space-y-1.5 text-sm">{w.certifications.map((c) => <li key={c} className="flex items-start gap-2"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-accent-600" aria-hidden />{c}</li>)}</ul>
                <p className="mt-2 text-[13px] text-slate-500">Informadas pela oficina.</p></div>
            )}
          </Card>

          <div className="grid gap-6 grid-cols-[minmax(0,1fr)] xl:grid-cols-2">
            <Card className="p-5 sm:p-6">
              <h2 className="mb-3 text-lg font-bold">Horários</h2>
              {configured ? (
                <dl className="space-y-1 text-sm">{WEEKDAYS.map(({ id: d, label }) => (
                  <div key={d} className={`flex justify-between gap-3 rounded-lg px-2 py-1 ${d === today ? "bg-brand-50 font-semibold" : ""}`}><dt>{label}</dt><dd className={w.opening_hours[d]?.length ? "num text-right whitespace-nowrap" : "text-slate-500"}>{periodsLabel(w.opening_hours[d])}</dd></div>
                ))}</dl>
              ) : <p className="text-sm text-slate-500">A oficina ainda não publicou o horário de funcionamento.</p>}
            </Card>
            <Card className="p-5 sm:p-6">
              <h2 className="mb-3 text-lg font-bold">Como chegar</h2>
              <p className="flex items-start gap-2 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />{address || "Endereço não informado"}</p>
              {w.phone && <p className="mt-1 flex items-center gap-2 text-sm"><Phone className="size-4 text-slate-500" aria-hidden /><a href={`tel:${w.phone}`} className="num inline-flex min-h-11 items-center text-brand-700 underline">{w.phone}</a></p>}
              {routes.length > 0 ? (
                <div className="mt-3 grid gap-2"><p className="text-sm font-semibold">Traçar rota com</p>{routes.map((r) => <a key={r.label} href={r.href} target="_blank" rel="noreferrer" className={buttonClass("secondary", "justify-start")}><Navigation className="size-4 text-accent-600" aria-hidden /> {r.label}</a>)}</div>
              ) : <p className="mt-3 text-sm text-slate-500">Sem ponto no mapa. Ligue para confirmar o endereço.</p>}
            </Card>
          </div>

          <Card className="p-5 sm:p-6">
            <h2 className="mb-2 text-lg font-bold">Serviços</h2>
            {svc.length === 0 ? <p className="text-sm text-slate-500">A oficina ainda não publicou a lista de serviços.</p> : (
              <ul className="divide-y divide-slate-200 text-sm">
                {svc.map((s) => <li key={s.id} className="flex justify-between gap-3 py-3"><div><div className="font-semibold">{s.name}</div>{s.description && <div className="text-[13px] text-slate-500">{s.description}</div>}</div>
                  <div className="shrink-0 text-right"><div className={s.price_from_cents != null ? "num" : ""}>{s.price_from_cents != null ? `a partir de ${formatBRL(s.price_from_cents)}` : "sob orçamento"}</div>{s.duration_minutes && <div className="num text-[13px] text-slate-500">{minutesLabel(s.duration_minutes)}</div>}</div></li>)}
              </ul>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-bold">Avaliações de clientes</h2>
            {rv.length === 0 ? <p className="text-sm text-slate-500">Ainda sem avaliações. Só avalia quem teve o veículo entregue pela oficina.</p> : (
              <>
                <div className="mb-5 grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
                  <div><div className="num text-4xl leading-none font-semibold">{avg?.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</div><p className="mt-1 text-[13px] text-slate-500">de 5</p></div>
                  <ul className="space-y-1">{[5, 4, 3, 2, 1].map((n) => { const c = rv.filter((x) => x.rating === n).length; return (
                    <li key={n} className="grid grid-cols-[1rem_minmax(0,1fr)_2rem] items-center gap-2 text-[13px]"><span className="num">{n}</span><span className="h-2 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(c / rv.length) * 100}%` }} /></span><span className="num text-right text-slate-500">{c}</span></li>); })}</ul>
                </div>
                <ul className="divide-y divide-slate-200 text-sm">
                  {rv.slice(0, 20).map((x) => (
                    <li key={x.id} className="py-3"><span className="flex items-center gap-2"><span role="img" aria-label={`${x.rating} de 5 estrelas`} className="flex">{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`size-4 ${n <= x.rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} aria-hidden />)}</span><span className="num text-[13px] text-slate-500">{formatDate(x.created_at)}</span></span>{x.comment && <p className="mt-1">{x.comment}</p>}</li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>

        <Card id="agendar" className="scroll-mt-24 p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-bold">Pedir horário</h2>
          {!canManage(ctx.role) ? <Notice tone="info">Peça a um titular, administrador ou gestor da conta para agendar.</Notice>
            : vList.length === 0 ? <div className="space-y-3"><Notice tone="info">Cadastre um veículo para agendar.</Notice><LinkButton href="/app/veiculos/novo">Cadastrar veículo</LinkButton></div>
            : compatible.length === 0 ? <Notice tone="info">Esta oficina não atende os tipos de veículo da sua garagem.</Notice> : (
            <AppointmentForm workshopId={w.id} slots={configured} today={todayIso()} vehicles={compatible.map((v) => ({ id: v.id, label: `${vehicleLabel(v)}, ${vehicleIdText(v)}`,
              // itens que não existem neste tipo de veículo; o que ele já usa continua
              hidden: items.filter((c) => !catalogAppliesTo(c, v) && !inUse?.get(v.id)?.has(c.id)).map((c) => c.id) }))}
              services={svc.map(({ id: sid, name, price_from_cents, duration_minutes }) => ({ id: sid, name, price_from_cents, duration_minutes }))} catalog={items.map(({ id: cid, name }) => ({ id: cid, name }))}
              contactName={ctx.profile?.full_name ?? ""} contactPhone={ctx.profile?.phone ?? ""} />
          )}
        </Card>
      </div>
    </>
  );
}
