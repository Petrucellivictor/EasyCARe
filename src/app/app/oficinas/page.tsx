import type { Metadata } from "next";
import Link from "next/link";
import { MapPin, Star } from "lucide-react";
import { getContext } from "@/lib/auth";
import { Card, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { VehicleType, Workshop } from "@/lib/types";

export const metadata: Metadata = { title: "Encontrar oficinas" };
const TYPES = Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[];

export default async function WorkshopsSearchPage({ searchParams }: { searchParams: Promise<{ uf?: string; cidade?: string; tipo?: string; q?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const clean = (v?: string) => (v ?? "").trim().replace(/[,%()*]/g, "");
  const uf = clean(sp.uf).toUpperCase().slice(0, 2);
  const cidade = clean(sp.cidade);
  const q = clean(sp.q);
  const tipo = TYPES.includes(sp.tipo as VehicleType) ? (sp.tipo as VehicleType) : "";

  let query = ctx.supabase.from("workshops").select("id, name, city, state, district, specialties, vehicle_types, description").eq("status", "approved").order("name").limit(60);
  if (uf) query = query.eq("state", uf);
  if (cidade) query = query.ilike("city", `%${cidade}%`);
  if (tipo) query = query.contains("vehicle_types", [tipo]);
  if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%`);
  const [{ data }, { data: ratings }] = await Promise.all([query, ctx.supabase.rpc("workshop_ratings")]);
  const list = (data ?? []) as Pick<Workshop, "id" | "name" | "city" | "state" | "district" | "specialties" | "vehicle_types" | "description">[];
  const rate = new Map(((ratings ?? []) as { workshop_id: string; avg_rating: number; review_count: number }[]).map((r) => [r.workshop_id, r]));

  return (
    <>
      <PageHeader title="Encontrar oficinas" description="Oficinas verificadas pela equipe EasyCARe. Ao agendar, você escolhe o que a oficina pode ver do seu veículo." />
      <form className="mb-6 grid gap-3 sm:grid-cols-5" role="search">
        <label className="sr-only" htmlFor="q">Nome ou especialidade</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Nome ou especialidade" className="sm:col-span-2" />
        <label className="sr-only" htmlFor="cidade">Cidade</label>
        <Input id="cidade" name="cidade" defaultValue={cidade} placeholder="Cidade" />
        <div className="grid grid-cols-2 gap-3">
          <label className="sr-only" htmlFor="uf">UF</label>
          <Input id="uf" name="uf" defaultValue={uf} placeholder="UF" maxLength={2} className="uppercase" />
          <label className="sr-only" htmlFor="tipo">Tipo de veículo</label>
          <Select id="tipo" name="tipo" defaultValue={tipo}><option value="">Todos</option>{TYPES.map((t) => <option key={t} value={t}>{VEHICLE_TYPE_LABEL[t]}</option>)}</Select>
        </div>
        <button className={buttonClass("primary")}>Buscar</button>
      </form>
      {list.length === 0 ? <EmptyState icon={<MapPin className="size-6" />} title="Nenhuma oficina encontrada" description="Tente outra cidade ou remova filtros. Novas oficinas entram após aprovação." /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((w) => {
            const r = rate.get(w.id);
            return (
              <Link key={w.id} href={`/app/oficinas/${w.id}`} className="block focus-visible:outline-none">
                <Card className="h-full p-5 transition-shadow hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold">{w.name}</h2>
                    <span className="num flex shrink-0 items-center gap-1 text-sm text-amber-600"><Star className="size-4 fill-current" aria-hidden />{r ? `${r.avg_rating} (${r.review_count})` : "novo"}</span>
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><MapPin className="size-4" aria-hidden /> {[w.district, w.city, w.state].filter(Boolean).join(", ")}</p>
                  <p className="mt-2 text-xs text-slate-500">{w.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t]).join(" · ")}</p>
                  {w.specialties.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{w.specialties.slice(0, 5).map((s) => <span key={s} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-800">{s}</span>)}</div>}
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
