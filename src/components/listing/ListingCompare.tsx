import Link from "next/link";
import { Columns3 } from "lucide-react";
import { Card, EmptyState, buttonClass } from "@/components/ui/primitives";
import { FUEL_LABEL, TRANSMISSION_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatKm } from "@/lib/format";
import { CONDITION_LABEL, historyIndicator, VERIFIED_SHORT, yearsLabel, type HistorySummary, type ListingDetailData } from "@/lib/listings";
import { RemoveFromCompare } from "./CompareControls";
import { ListingImage } from "./ListingImage";

type Item = { detail: ListingDetailData; history: HistorySummary | null };
type Row = { label: string; value: (i: Item) => string; best?: (i: Item) => number | null; bestLabel?: string };
const DASH = "Não informado";

const ROWS: Row[] = [
  { label: "Preço", value: (i) => formatBRL(i.detail.price_cents), best: (i) => i.detail.price_cents, bestLabel: "menor preço" },
  { label: "Ano", value: (i) => yearsLabel(i.detail.vehicle), best: (i) => -(i.detail.vehicle.model_year ?? i.detail.vehicle.manufacture_year ?? 0) || null, bestLabel: "mais novo" },
  { label: "Quilometragem", value: (i) => formatKm(i.detail.vehicle.current_km), best: (i) => i.detail.vehicle.current_km, bestLabel: "menor km" },
  { label: "Tipo", value: (i) => VEHICLE_TYPE_LABEL[i.detail.vehicle.vehicle_type] },
  { label: "Versão", value: (i) => i.detail.vehicle.version_name ?? DASH },
  { label: "Motor", value: (i) => i.detail.vehicle.engine ?? DASH },
  { label: "Combustível", value: (i) => (i.detail.vehicle.fuel ? FUEL_LABEL[i.detail.vehicle.fuel] : DASH) },
  { label: "Câmbio", value: (i) => (i.detail.vehicle.transmission ? TRANSMISSION_LABEL[i.detail.vehicle.transmission] : DASH) },
  { label: "Cor", value: (i) => i.detail.vehicle.color ?? DASH },
  { label: "Conservação", value: (i) => (i.detail.condition ? CONDITION_LABEL[i.detail.condition] : DASH) },
  { label: "Local", value: (i) => `${i.detail.city}, ${i.detail.state}` },
  { label: "Documentos", value: (i) => (i.detail.is_verified ? VERIFIED_SHORT : "Sem análise") },
  { label: "Serviços registrados", value: (i) => (i.history ? String(i.history.services) : "Não compartilhado") },
  { label: "Último serviço", value: (i) => (i.history ? formatDate(i.history.last_date) : "Não compartilhado") },
  { label: "Regularidade", value: (i) => (i.history ? historyIndicator(i.history).regularityLabel : "Não compartilhado") },
  { label: "Serviços preventivos", value: (i) => { const s = i.history && historyIndicator(i.history).preventiveShare; return s == null ? "Não compartilhado" : `${s}%`; } },
];

export function ListingCompare({ items, base }: { items: Item[]; base: string }) {
  if (items.length === 0) {
    return <EmptyState icon={<Columns3 className="size-6" />} title="Nenhum anúncio para comparar" description="Marque “Comparar” em até 3 anúncios da busca." action={<Link href={base} className={buttonClass("primary")}>Ver anúncios</Link>} />;
  }
  const ids = items.map((i) => i.detail.id);
  return (
    <>
      <Card className="overflow-x-auto" role="region" aria-label="Comparação de anúncios" tabIndex={0}>
        <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm" style={{ minWidth: 112 + items.length * 172 }}>
          <caption className="sr-only">Comparação de {items.length} anúncios</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-28 bg-panel p-3 align-bottom sm:w-48 sm:p-4"><span className="sr-only">Característica</span></th>
              {items.map(({ detail: d }) => (
                <th key={d.id} scope="col" className="p-3 align-top font-normal sm:p-4">
                  <ListingImage photoId={d.photos[0]} type={d.vehicle.vehicle_type} alt="" className="aspect-[4/3] rounded-[14px]" />
                  <div className="mt-2 flex items-start gap-1">
                    <Link href={`${base}/${d.id}`} className="min-w-0 flex-1 py-2 leading-snug font-bold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">{d.title}</Link>
                    <RemoveFromCompare id={d.id} base={base} shown={ids} title={d.title} />
                  </div>
                  {d.is_demo && <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-bold text-brand-950">DEMO</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const scores = items.map((i) => r.best?.(i) ?? null);
              const nums = scores.filter((s): s is number => s !== null);
              const best = nums.length > 1 && new Set(nums).size > 1 ? Math.min(...nums) : null;
              return (
                <tr key={r.label}>
                  <th scope="row" className="sticky left-0 z-10 border-t border-slate-200 bg-panel p-3 align-top text-[13px] font-semibold text-slate-500 sm:p-4">{r.label}</th>
                  {items.map((i, k) => {
                    const text = r.value(i);
                    const muted = text === DASH || text === "Não compartilhado" || text === "Sem análise";
                    const win = best !== null && scores[k] === best;
                    return (
                      <td key={i.detail.id} className={`border-t border-slate-200 p-3 align-top sm:p-4 ${/\d/.test(text) ? "num" : ""} ${muted ? "text-slate-500" : "font-semibold"}`}>
                        {text}{win && <span className="mt-1 block w-fit rounded-full bg-accent-50 px-2 py-0.5 font-sans text-[11px] font-bold text-accent-700">{r.bestLabel}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {items.length < 3 && <Link href={base} className={buttonClass("secondary", "mt-5")}>Adicionar outro anúncio</Link>}
    </>
  );
}
