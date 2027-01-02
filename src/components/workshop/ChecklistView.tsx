import { CHECKLIST_ITEM_STATUS } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";
import { formatUsage } from "@/lib/usage";
import type { ChecklistKind, FuelType, VehicleType } from "@/lib/types";
import { PhotoStrip } from "./PhotoStrip";

export interface ChecklistItem { section: string; label: string; status: keyof typeof CHECKLIST_ITEM_STATUS; note: string | null; photo_path: string | null }
export interface Checklist {
  id: string; kind: ChecklistKind; km: number | null; fuel_level: number | null; notes: string | null; performed_at: string;
  customer_confirmed_at: string | null; signature_path: string | null; signer_name: string | null;
  checklist_items: ChecklistItem[]; checklist_photos: { path: string }[];
}
export const CHECKLIST_COLUMNS = "id, kind, km, fuel_level, notes, performed_at, customer_confirmed_at, signature_path, signer_name, checklist_items(section, label, status, note, photo_path), checklist_photos(path)";

export function checklistPaths(list: Checklist[]): (string | null)[] {
  return list.flatMap((c) => [c.signature_path, ...c.checklist_items.map((i) => i.photo_path), ...c.checklist_photos.map((p) => p.path)]);
}

const TONE: Record<keyof typeof CHECKLIST_ITEM_STATUS, string> = {
  ok: "text-status-ok-ink", attention: "text-amber-700", damaged: "text-status-overdue-ink font-semibold", na: "text-slate-600",
};

/** Resumo do checklist: avarias, pontos de atenção, fotos e assinatura. */
export function ChecklistView({ checklist: c, urls, type, fuel }: { checklist: Checklist; urls: Map<string, string>; type: VehicleType; fuel: FuelType | null }) {
  const flagged = c.checklist_items.filter((i) => i.status === "attention" || i.status === "damaged");
  const okPhotos = c.checklist_items.filter((i) => i.photo_path && !flagged.includes(i)).map((i) => i.photo_path as string);
  const signature = c.signature_path ? urls.get(c.signature_path) : null;
  return (
    <div className="text-[15px]">
      <p className="text-slate-600"><span className="num">{formatDateTime(c.performed_at)}</span>{c.km != null && <>, <span className="num">{formatUsage(c.km, type)}</span></>}{c.fuel_level != null && <>, {fuel === "electric" ? "bateria" : "combustível"} <span className="num">{c.fuel_level}%</span></>}</p>
      {flagged.length === 0 ? <p className="mt-2 text-slate-600">Nenhuma avaria ou ponto de atenção registrado.</p> : (
        <ul className="mt-3 space-y-2.5">
          {flagged.map((i) => (
            <li key={`${i.section}-${i.label}`} className="flex gap-3">
              {i.photo_path && <div className="shrink-0"><PhotoStrip photos={[i.photo_path]} urls={urls} label={i.label} size="size-14" /></div>}
              <div className="min-w-0"><span className={TONE[i.status]}>{CHECKLIST_ITEM_STATUS[i.status]}</span>: {i.label}{i.note && <span className="block text-slate-600">{i.note}</span>}</div>
            </li>
          ))}
        </ul>
      )}
      {c.checklist_photos.length + okPhotos.length > 0 && <div className="mt-3"><PhotoStrip photos={[...c.checklist_photos.map((p) => p.path), ...okPhotos]} urls={urls} label="Fotos do veículo" size="size-14" /></div>}
      {c.notes && <p className="mt-3 text-slate-600">{c.notes}</p>}
      <div className="mt-3 border-t border-slate-200 pt-3">
        {c.customer_confirmed_at ? (
          <>
            {signature && (
              // eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL
              <img src={signature} alt={`Assinatura de ${c.signer_name ?? "cliente"}`} className="mb-1.5 h-20 max-w-full rounded-lg bg-white object-contain" />
            )}
            <p className="text-[13px] font-semibold text-status-ok-ink">{signature ? "Assinado" : "Confirmado"} por {c.signer_name || "cliente"} em <span className="num">{formatDateTime(c.customer_confirmed_at)}</span></p>
          </>
        ) : <p className="text-[13px] font-semibold text-amber-700">Aguardando confirmação do cliente</p>}
      </div>
    </div>
  );
}
