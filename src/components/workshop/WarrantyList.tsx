import Link from "next/link";
import { FileText, ImageIcon } from "lucide-react";
import { formatDate } from "@/lib/format";
import { formatUsage } from "@/lib/usage";
import type { VehicleType } from "@/lib/types";
import { diffDays } from "@/lib/maintenance/dates";
import { WARRANTY_STATE_CLS, WARRANTY_STATE_LABEL, warrantyState, type WarrantyState } from "@/lib/workshop-warranty";
import { workshopFileHref } from "@/lib/workshop-links";

export interface WarrantyFile { kind: "invoice" | "photo"; path: string; name: string | null }
export interface WarrantyRow {
  id: string; part_name: string; manufacturer: string | null; reference: string | null; installed_at: string; warranty_until: string | null; km_limit: number | null; conditions: string | null;
  warranty_files: WarrantyFile[]; vehicle?: string | null; workshop?: string | null; currentKm?: number | null; type?: VehicleType; soId?: string | null; soNumber?: number | null;
}
export const WARRANTY_COLUMNS = "id, part_name, manufacturer, reference, installed_at, warranty_until, km_limit, conditions, warranty_files(kind, path, name)";

export function WarrantyBadge({ state }: { state: WarrantyState }) {
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-bold ring-1 ring-inset ${WARRANTY_STATE_CLS[state]}`}>{WARRANTY_STATE_LABEL[state]}</span>;
}

export function warrantyLimit(w: { warranty_until: string | null; km_limit: number | null }, type: VehicleType): string {
  return [w.warranty_until && `até ${formatDate(w.warranty_until)}`, w.km_limit && `até ${formatUsage(w.km_limit, type)}`].filter(Boolean).join(" ou ");
}

export function WarrantyFiles({ files }: { files: WarrantyFile[] }) {
  if (files.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-x-4">
      {files.map((f) => (
        <a key={f.path} href={workshopFileHref(f.path)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] link">
          {f.kind === "invoice" ? <FileText className="size-4" aria-hidden /> : <ImageIcon className="size-4" aria-hidden />} {f.kind === "invoice" ? "Nota fiscal" : "Foto da peça"}
        </a>
      ))}
    </span>
  );
}

/** Garantias do veículo, da que vence antes para a que vence depois. */
export function WarrantyList({ rows, today, type = "other" }: { rows: WarrantyRow[]; today: string; type?: VehicleType }) {
  return (
    <ul className="divide-y divide-slate-200 text-[15px]">
      {rows.map((w) => {
        const state = warrantyState(w, today, w.currentKm);
        const days = w.warranty_until ? diffDays(today, w.warranty_until) : null;
        return (
          <li key={w.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="font-semibold">{w.part_name}</p>{(w.manufacturer || w.reference) && <p className="text-[13px] text-slate-600">{[w.manufacturer, w.reference && `ref. ${w.reference}`].filter(Boolean).join(", ")}</p>}</div>
              <WarrantyBadge state={state} />
            </div>
            <p className="mt-1 text-slate-600">Válida <span className="num">{warrantyLimit(w, w.type ?? type)}</span>{state === "expiring" && days != null && <strong className="text-status-soon-ink"> ({days === 0 ? "vence hoje" : `${days} ${days === 1 ? "dia" : "dias"}`})</strong>}</p>
            {(w.vehicle || w.workshop) && <p className="text-[13px] text-slate-600">{[w.vehicle, w.workshop].filter(Boolean).join(", ")}{w.soId && <>, <Link className="inline-block py-3 underline" href={`/app/agendamentos/os/${w.soId}`}>OS <span className="num">{w.soNumber}</span></Link></>}</p>}
            {w.conditions && <p className="mt-1 text-[13px] text-slate-600">{w.conditions}</p>}
            <WarrantyFiles files={w.warranty_files} />
          </li>
        );
      })}
    </ul>
  );
}
