import Link from "next/link";
import { Columns3 } from "lucide-react";
import { Card, EmptyState, buttonClass } from "@/components/ui/primitives";
import { FUEL_LABEL, TRANSMISSION_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate } from "@/lib/format";
import { formatUsage, isWatercraft, usageCopy } from "@/lib/usage";
import { CONDITION_LABEL, historyIndicator, VERIFIED_SHORT, yearsLabel, type HistorySummary, type ListingDetailData } from "@/lib/listings";
import { RemoveFromCompare } from "./CompareControls";
import { ListingImage } from "./ListingImage";

type Item = { detail: ListingDetailData; history: HistorySummary | null };
type Row = { label: string; value: (i: Item) => string; best?: (i: Item) => number | null; bestLabel?: string };
const DASH = "Não informado";

/** Quilômetro e hora não se comparam: com tipos misturados, a linha vira "Uso" e ninguém ganha destaque. */
function usageRow(items: Item[]): Row {
  const water = items.filter((i) => isWatercraft(i.detail.vehicle.vehicle_type)).length;
  const mixed = water > 0 && water < items.length;
  return {
    label: mixed ? "Uso" : usageCopy(items[0].detail.vehicle.vehicle_type).noun,
    value: (i) => formatUsage(i.detail.vehicle.current_km, i.detail.vehicle.vehicle_type),
    best: (i) => (mixed ? null : i.detail.vehicle.current_km), bestLabel: water ? "menos horas" : "menor km",
  };
}

const ROWS: Row[] = [
  { label: "Preço", value: (i) => formatBRL(i.detail.price_cents), best: (i) => i.detail.price_cents, bestLabel: "menor preço" },
  { label: "Ano", value: (i) => yearsLabel(i.detail.vehicle), best: (i) => -(i.detail.vehicle.model_year ?? i.detail.vehicle.manufacture_year ?? 0) || null, bestLabel: "mais novo" },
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
  { label: "Último serviço", value: (i) => (i.history ? i.history.last_date ? formatDate(i.history.last_date) : "Sem registros" : "Não compartilhado") },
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
        <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[15px]" style={{ minWidth: 128 + items.length * 176 }}>
          <caption className="sr-only">Comparação de {items.length} anúncios</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-32 bg-panel p-3 align-bottom sm:w-48 sm:p-4"><span className="sr-only">Característica</span></th>
              {items.map(({ detail: d }) => (
                <th key={d.id} scope="col" className="p-3 align-top font-normal sm:p-4">
                  <ListingImage photoId={d.photos[0]} type={d.vehicle.vehicle_type} alt="" className="aspect-[4/3] rounded-[10px]" />
                  <div className="mt-2 flex items-start gap-1">
                    <Link href={`${base}/${d.id}`} className="min-w-0 flex-1 py-2 leading-snug font-semibold link">{d.title}</Link>
                    <RemoveFromCompare id={d.id} base={base} shown={ids} title={d.title} />
                  </div>
                  {d.is_demo && <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[13px] font-bold text-brand-950">DEMO</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...ROWS.slice(0, 2), usageRow(items), ...ROWS.slice(2)].map((r) => {
              const scores = items.map((i) => r.best?.(i) ?? null);
              const nums = scores.filter((s): s is number => s !== null);
              const best = nums.length > 1 && new Set(nums).size > 1 ? Math.min(...nums) : null;
              return (
                <tr key={r.label}>
                  <th scope="row" className="sticky left-0 z-10 border-t border-slate-200 bg-panel p-3 align-top text-sm font-medium text-slate-600 sm:p-4">{r.label}</th>
                  {items.map((i, k) => {
                    const text = r.value(i);
                    const muted = text === DASH || text === "Não compartilhado" || text === "Sem análise";
                    const win = best !== null && scores[k] === best;
                    return (
                      <td key={i.detail.id} className={`border-t border-slate-200 p-3 align-top sm:p-4 ${/\d/.test(text) ? "num" : ""} ${muted ? "text-slate-600" : r.best ? "text-xl font-bold" : "font-semibold"}`}>
                        {text}{win && <span className="mt-0.5 block font-sans text-sm font-semibold text-accent-700">{r.bestLabel}</span>}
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
