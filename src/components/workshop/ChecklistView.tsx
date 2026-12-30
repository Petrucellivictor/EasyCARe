import { CHECKLIST_ITEM_STATUS } from "@/lib/labels";
import { formatDateTime, formatKm } from "@/lib/format";
import type { ChecklistKind } from "@/lib/types";

export interface Checklist {
  id: string; kind: ChecklistKind; km: number | null; fuel_level: number | null; notes: string | null; performed_at: string;
  customer_confirmed_at: string | null;
  checklist_items: { section: string; label: string; status: keyof typeof CHECKLIST_ITEM_STATUS; note: string | null }[];
}

const TONE: Record<keyof typeof CHECKLIST_ITEM_STATUS, string> = {
  ok: "text-status-ok-ink", attention: "text-amber-700", damaged: "text-status-overdue-ink font-medium", na: "text-slate-400",
};

/** Resumo do checklist: destaca avarias e pontos de atenção. */
export function ChecklistView({ checklist: c }: { checklist: Checklist }) {
  const flagged = c.checklist_items.filter((i) => i.status === "attention" || i.status === "damaged");
  return (
    <div className="text-sm">
      <p className="text-slate-600"><span className="num">{formatDateTime(c.performed_at)}</span> · <span className="num">{formatKm(c.km)}</span>{c.fuel_level != null && <> · combustível <span className="num">{c.fuel_level}%</span></>}</p>
      {c.customer_confirmed_at
        ? <p className="mt-1 text-xs font-medium text-status-ok-ink">Confirmado pelo cliente em {formatDateTime(c.customer_confirmed_at)}</p>
        : <p className="mt-1 text-xs text-amber-700">Aguardando confirmação do cliente</p>}
      {flagged.length === 0 ? <p className="mt-2 text-slate-600">Nenhuma avaria ou ponto de atenção registrado.</p> : (
        <ul className="mt-2 space-y-1">
          {flagged.map((i) => (
            <li key={`${i.section}-${i.label}`}><span className={TONE[i.status]}>{CHECKLIST_ITEM_STATUS[i.status]}</span> · {i.section}: {i.label}{i.note && <span className="text-slate-500"> ({i.note})</span>}</li>
          ))}
        </ul>
      )}
      {c.notes && <p className="mt-2 text-slate-600">{c.notes}</p>}
    </div>
  );
}
