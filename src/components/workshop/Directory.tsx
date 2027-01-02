"use client";
import { sessionMessage } from "@/lib/session-ended";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { Crosshair, Loader2, MapPin, Star, Store, X } from "lucide-react";
import { searchNearby } from "@/app/app/oficinas/actions";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, Notice, buttonClass } from "@/components/ui/primitives";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { VehicleType } from "@/lib/types";
import { openStatus } from "@/lib/workshop-hours";
import { formatDistance } from "@/lib/workshop-map";
import type { WorkshopFilters, WorkshopResult } from "@/lib/workshop-search";
import { askPosition } from "./geolocation";

const TYPES = Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[];
const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

function toQuery(f: WorkshopFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.cidade) p.set("cidade", f.cidade);
  if (f.uf) p.set("uf", f.uf);
  if (f.tipo) p.set("tipo", f.tipo);
  if (f.nota) p.set("nota", f.nota);
  if (f.abertas) p.set("abertas", "1");
  return p.toString();
}

/** Busca de oficinas. Os filtros ficam no endereço; a posição do usuário, só na memória desta tela. */
export function Directory({ filters, initial, now }: { filters: WorkshopFilters; initial: WorkshopResult[]; now: string }) {
  const router = useRouter();
  const [f, setF] = useState(filters);
  const [pending, start] = useTransition();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [near, setNear] = useState<{ key: string; list: WorkshopResult[] } | null>(null);
  const [geo, setGeo] = useState<{ busy?: boolean; error?: string }>({});
  const active = toQuery(filters);

  const go = (next: WorkshopFilters) => { setF(next); const q = toQuery(next); start(() => router.push(q ? `/app/oficinas?${q}` : "/app/oficinas", { scroll: false })); };
  useEffect(() => {
    if (!pos) return;
    let alive = true;
    void searchNearby(filters, pos.lat, pos.lng).catch((e: unknown) => ({ error: sessionMessage(e) ?? "Sem conexão. Tente de novo.", list: undefined })).then((r) => {
      if (!alive) return;
      setGeo({ error: r.error });
      if (r.list) setNear({ key: active, list: r.list });
    });
    return () => { alive = false; };
    // `active` resume os filtros
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, active]);

  async function locate() {
    setGeo({ busy: true });
    const r = await askPosition();
    if ("error" in r) { setGeo({ error: r.error }); return; }
    // Três casas decimais (cerca de 100 m) bastam para ordenar.
    setPos({ lat: Number(r.lat.toFixed(3)), lng: Number(r.lng.toFixed(3)) });
  }
  const list = pos && near?.key === active ? near.list : initial;
  const loading = pending || geo.busy || (pos != null && near?.key !== active && !geo.error);
  const filtered = active !== "";
  const submit = (e: FormEvent) => { e.preventDefault(); go(f); };

  return (
    <>
      <form onSubmit={submit} role="search" className="card mb-5 space-y-3 p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_5.5rem_9.5rem_9rem_auto]">
          <div className="col-span-2 lg:col-span-1"><label className="sr-only" htmlFor="q">Oficina, serviço ou especialidade</label><Input id="q" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Oficina ou serviço" maxLength={80} /></div>
          <div><label className="sr-only" htmlFor="cidade">Cidade</label><Input id="cidade" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} placeholder="Cidade" maxLength={80} /></div>
          <div><label className="sr-only" htmlFor="uf">Estado</label><Select id="uf" value={f.uf} onChange={(e) => setF({ ...f, uf: e.target.value })}><option value="">UF</option>{UFS.map((u) => <option key={u}>{u}</option>)}</Select></div>
          <div><label className="sr-only" htmlFor="tipo">Tipo de veículo</label><Select id="tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as WorkshopFilters["tipo"] })}><option value="">Veículo</option>{TYPES.map((t) => <option key={t} value={t}>{VEHICLE_TYPE_LABEL[t]}</option>)}</Select></div>
          <div><label className="sr-only" htmlFor="nota">Nota mínima</label><Select id="nota" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value as WorkshopFilters["nota"] })}><option value="">Nota</option><option value="3">3 ou mais</option><option value="4">4 ou mais</option><option value="4.5">4,5 ou mais</option></Select></div>
          <button className={buttonClass("primary", "col-span-2 min-h-12 lg:col-span-1")}>{pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Buscar</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={filters.abertas} onClick={() => go({ ...f, abertas: !filters.abertas })}
            className={`min-h-11 rounded-full px-4 text-[15px] font-semibold ring-1 transition-colors ring-inset ${filters.abertas ? "bg-accent-500 text-brand-950 ring-accent-500" : "text-slate-700 ring-slate-200 hover:ring-brand-500"}`}>Abertas agora</button>
          <button type="button" aria-pressed={pos != null} disabled={geo.busy} onClick={() => { if (pos) { setPos(null); setNear(null); setGeo({}); } else void locate(); }}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold ring-1 transition-colors ring-inset ${pos ? "bg-accent-500 text-brand-950 ring-accent-500" : "text-slate-700 ring-slate-200 hover:ring-brand-500"}`}>
            {geo.busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Crosshair className="size-4" aria-hidden />} {pos ? "Mais perto primeiro" : "Ordenar por distância"}
          </button>
          {filtered && <button type="button" onClick={() => go({ q: "", cidade: "", uf: "", tipo: "", nota: "", abertas: false })} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-[15px] font-semibold text-slate-600 hover:text-ink"><X className="size-4" aria-hidden /> Limpar filtros</button>}
        </div>
        {pos && <p className="text-[13px] text-slate-600">Sua posição é usada só para calcular a distância agora. Ela não fica guardada.</p>}
        {geo.error && <Notice tone="error">{geo.error}</Notice>}
      </form>

      <p role="status" className="mb-3 text-[15px] text-slate-600">{loading ? "Buscando…" : `${list.length} ${list.length === 1 ? "oficina" : "oficinas"}`}</p>
      {list.length === 0 ? <EmptyState icon={<MapPin className="size-6" />} title="Nenhuma oficina com esses filtros" description={filters.abertas ? "Só aparecem como abertas as oficinas que publicaram o horário. Tente sem esse filtro." : "Tente outra cidade ou remova algum filtro. Novas oficinas entram depois da análise da equipe EasyCARe."} /> : (
        <ul className={`grid gap-4 md:grid-cols-2 ${loading ? "opacity-60" : ""}`}>
          {list.map((w) => {
            const st = openStatus(w.opening_hours, new Date(now));
            const dist = formatDistance(w.distance_km);
            return (
              <li key={w.id}>
                <Link href={`/app/oficinas/${w.id}`} className="card card-hover flex h-full flex-col overflow-hidden sm:flex-row">
                  <div className="relative grid h-36 shrink-0 place-items-center overflow-hidden bg-brand-50 text-brand-700 sm:h-auto sm:w-36">
                    {w.photoUrl
                      // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
                      ? <img src={w.photoUrl} alt="" className="absolute inset-0 size-full object-cover" /> : <Store className="size-8" aria-hidden />}
                  </div>
                  <div className="min-w-0 flex-1 p-4">
                    <div className="flex items-start justify-between gap-2"><h2 className="font-bold">{w.name}</h2>
                      <span className="num flex shrink-0 items-center gap-1 text-[15px] font-semibold">{w.avg_rating != null ? <><Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />{Number(w.avg_rating).toLocaleString("pt-BR")} <span className="font-normal text-slate-600">({w.review_count})</span></> : <span className="font-sans text-[13px] font-normal text-slate-600">Sem avaliações</span>}</span></div>
                    <p className="mt-0.5 text-[15px] text-slate-600">{[w.district, w.city, w.state].filter(Boolean).join(", ")}{dist && <>, a <span className="num font-semibold text-ink">{dist}</span></>}{pos && !dist && <span className="text-slate-600"> (sem ponto no mapa)</span>}</p>
                    {st && <p className={`mt-1 text-[15px] font-semibold ${st.open ? "text-status-ok-ink" : "text-slate-600"}`}>{st.label}</p>}
                    <p className="mt-1 text-[13px] text-slate-600">{w.vehicle_types.map((t) => VEHICLE_TYPE_LABEL[t]).join(", ")}</p>
                    {w.specialties.length > 0 && <div className="mt-2.5 flex flex-wrap gap-1.5">{w.specialties.slice(0, 4).map((s) => <span key={s} className="rounded-full bg-brand-50 px-2 py-0.5 text-[13px] text-brand-800">{s}</span>)}</div>}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
