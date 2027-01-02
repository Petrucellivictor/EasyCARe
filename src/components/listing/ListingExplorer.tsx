import { ScrollNav } from "@/components/ui/ScrollNav";
import Link from "next/link";
import { CarFront, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { EmptyState, buttonClass } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { FUEL_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatNumber } from "@/lib/format";
import { activeFilterCount, changeType, filtersToQuery, PAGE_SIZE, sortLabel, SORTS, UFS, type ListingCardData, type ListingFilters } from "@/lib/listings";
import { isWatercraft } from "@/lib/usage";
import { FUEL_TYPES, VEHICLE_TYPES } from "@/lib/validation";
import { CompareBar } from "./CompareControls";
import { FilterPanel } from "./FilterPanel";
import { ListingCard } from "./ListingCard";

const thousands = (n: number | null) => (n === null ? "" : formatNumber(n));

/** Busca de anúncios usada em /anuncios (visitante) e em /app/classificados. */
export function ListingExplorer({ base, filters: f, cards, total, favorites, loggedIn, raisedBar }: {
  base: string; filters: ListingFilters; cards: ListingCardData[]; total: number; favorites: Set<string>; loggedIn: boolean; raisedBar: boolean;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const count = activeFilterCount(f);
  const water = f.tipo !== null && isWatercraft(f.tipo);
  const chips: [string, Partial<ListingFilters>][] = [];
  if (f.q) chips.push([`“${f.q}”`, { q: "" }]);
  if (f.tipo) chips.push([VEHICLE_TYPE_LABEL[f.tipo], changeType(f, null)]);
  if (f.precoMin !== null) chips.push([`a partir de R$ ${thousands(f.precoMin)}`, { precoMin: null }]);
  if (f.precoMax !== null) chips.push([`até R$ ${thousands(f.precoMax)}`, { precoMax: null }]);
  if (f.anoMin !== null) chips.push([`de ${f.anoMin}`, { anoMin: null }]);
  if (f.anoMax !== null) chips.push([`até ${f.anoMax}`, { anoMax: null }]);
  if (f.kmMax !== null) chips.push([`até ${thousands(f.kmMax)} ${water ? "h" : "km"}`, { kmMax: null }]);
  if (f.combustivel) chips.push([FUEL_LABEL[f.combustivel], { combustivel: null }]);
  if (f.uf) chips.push([f.uf, { uf: "" }]);
  if (f.cidade) chips.push([f.cidade, { cidade: "" }]);

  return (
    <>
      <ScrollNav label="Tipo de veículo" activeKey={f.tipo ?? "todos"} className="-mx-4 mb-4 px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-2">
          {[null, ...VEHICLE_TYPES].map((t) => {
            const on = f.tipo === t;
            return (
              <li key={t ?? "todos"}>
                <Link href={`${base}${filtersToQuery(f, changeType(f, t))}`} aria-current={on ? "true" : undefined} scroll={false}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-[10px] px-4 text-[15px] font-semibold transition-colors ${on ? "bg-brand-600 text-white" : "bg-panel text-slate-700 ring-1 ring-slate-200 ring-inset hover:ring-slate-300"}`}>
                  {t && <VehicleTypeIcon type={t} className="size-4" />}{t ? VEHICLE_TYPE_LABEL[t] : "Todos"}
                </Link>
              </li>
            );
          })}
        </ul>
      </ScrollNav>

      <form action={base} role="search" className="grid items-start gap-6 lg:grid-cols-[236px_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        {f.tipo && <input type="hidden" name="tipo" value={f.tipo} />}
        <div className="lg:order-2">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-slate-400" aria-hidden />
              <label htmlFor="q" className="sr-only">Marca, modelo ou versão</label>
              <Input id="q" name="q" type="search" defaultValue={f.q} placeholder="Marca, modelo ou versão" className="bg-panel pl-11" />
            </div>
            <button className={buttonClass("primary", "min-h-12")}>Buscar</button>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-[17px] text-slate-700" role="status"><span className="num text-[22px] font-bold text-ink">{formatNumber(total)}</span> {total === 1 ? "anúncio" : "anúncios"}</p>
            <SortLinks base={base} f={f} />
          </div>
          {chips.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-x-2" aria-label="Filtros ativos">
              {chips.map(([label, change]) => (
                <li key={label}><Link href={`${base}${filtersToQuery(f, { ...change, pagina: 1 })}`} className="group inline-flex min-h-11 min-w-11 items-center rounded-lg text-sm font-semibold text-brand-800"><span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-100 pr-2.5 pl-3.5 group-hover:bg-brand-200">{label}<X className="size-3.5" aria-hidden /></span><span className="sr-only">(remover filtro)</span></Link></li>
              ))}
              <li><Link href={base} className="inline-flex min-h-11 items-center px-2 text-[13px] font-semibold text-slate-600 underline underline-offset-4 hover:text-ink">Limpar tudo</Link></li>
            </ul>
          )}
        </div>

        <div className="lg:order-1 lg:row-span-2">
          <FilterPanel count={count}>
            <div className="card space-y-5 p-4">
              <Range legend="Preço (R$)" min={["precoMin", "Preço mínimo", thousands(f.precoMin)]} max={["precoMax", "Preço máximo", thousands(f.precoMax)]} />
              <Range legend="Ano" min={["anoMin", "Ano mínimo", f.anoMin?.toString() ?? ""]} max={["anoMax", "Ano máximo", f.anoMax?.toString() ?? ""]} />
              <Labeled label={water ? "Horas de motor até" : "Km até"} id="kmMax"><Input id="kmMax" name="kmMax" inputMode="numeric" defaultValue={thousands(f.kmMax)} placeholder={water ? "Ex.: 150" : "Ex.: 80.000"} className="num" /></Labeled>
              <Labeled label="Combustível" id="combustivel">
                <Select id="combustivel" name="combustivel" defaultValue={f.combustivel ?? ""}><option value="">Todos</option>{FUEL_TYPES.map((t) => <option key={t} value={t}>{FUEL_LABEL[t]}</option>)}</Select>
              </Labeled>
              <Labeled label="Estado" id="uf">
                <Select id="uf" name="uf" defaultValue={f.uf}><option value="">Todo o Brasil</option>{UFS.map((u) => <option key={u}>{u}</option>)}</Select>
              </Labeled>
              <Labeled label="Cidade" id="cidade"><Input id="cidade" name="cidade" defaultValue={f.cidade} placeholder="Ex.: Campinas" /></Labeled>
              {f.ordem !== "recent" && <input type="hidden" name="ordem" value={f.ordem} />}
              <button className={buttonClass("primary", "w-full")}>Aplicar filtros</button>
            </div>
          </FilterPanel>
        </div>

        <div className="lg:order-3">
          {cards.length === 0 ? (
            <EmptyState icon={<CarFront className="size-6" />} title={count > 0 ? "Nenhum anúncio com esses filtros" : "Ainda não há anúncios publicados"}
              description={count > 0 ? "Tente ampliar o preço, o ano ou a região." : "Os anúncios aparecem aqui depois que a equipe analisa os documentos do veículo."}
              action={count > 0 ? <Link href={base} className={buttonClass("secondary")}>Limpar filtros</Link> : <Link href="/app/classificados/novo" className={buttonClass("secondary")}>Anunciar meu veículo</Link>} />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-5">
              {cards.map((l) => <ListingCard key={l.id} l={l} base={base} favorite={favorites.has(l.id)} loggedIn={loggedIn} />)}
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Páginas" className="mt-8 flex items-center justify-center gap-3 text-sm">
              {f.pagina > 1 && <Link href={`${base}${filtersToQuery(f, { pagina: f.pagina - 1 })}`} className={buttonClass("secondary")}><ChevronLeft className="size-4" aria-hidden /> Anterior</Link>}
              <span className="num text-slate-600">{f.pagina} de {pages}</span>
              {f.pagina < pages && <Link href={`${base}${filtersToQuery(f, { pagina: f.pagina + 1 })}`} className={buttonClass("secondary")}>Próxima <ChevronRight className="size-4" aria-hidden /></Link>}
            </nav>
          )}
        </div>
      </form>
      <CompareBar base={base} raised={raisedBar} />
    </>
  );
}

function SortLinks({ base, f }: { base: string; f: ListingFilters }) {
  return (
    <details className="group relative">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-xl px-2 text-[15px] font-semibold text-slate-700 hover:text-ink [&::-webkit-details-marker]:hidden">
        Ordenar: {sortLabel(f.ordem, f.tipo)} <ChevronRight className="size-4 rotate-90 transition-transform group-open:-rotate-90" aria-hidden />
      </summary>
      <ul className="card absolute right-0 z-20 mt-1 w-52 p-1.5 shadow-xl">
        {SORTS.map((s) => (
          <li key={s}><Link href={`${base}${filtersToQuery(f, { ordem: s, pagina: 1 })}`} aria-current={f.ordem === s ? "true" : undefined}
            className={`flex min-h-11 items-center rounded-lg px-3 text-[15px] ${f.ordem === s ? "bg-brand-50 font-bold text-brand-800" : "hover:bg-slate-50"}`}>{sortLabel(s, f.tipo)}</Link></li>
        ))}
      </ul>
    </details>
  );
}

function Labeled({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return <div><label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-800">{label}</label>{children}</div>;
}
function Range({ legend, min, max }: { legend: string; min: [string, string, string]; max: [string, string, string] }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-slate-800">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {[min, max].map(([name, label, value], i) => <Input key={name} name={name} aria-label={label} inputMode="numeric" defaultValue={value} placeholder={i === 0 ? "de" : "até"} className="num" />)}
      </div>
    </fieldset>
  );
}
