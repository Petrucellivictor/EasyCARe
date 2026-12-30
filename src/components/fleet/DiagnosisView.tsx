import { Eye, HelpCircle, Info, OctagonAlert } from "lucide-react";
import { LIKELIHOOD_LABEL, URGENCY_LABEL, type Diagnosis, type Urgency } from "@/lib/ai/schema";
import type { SafetyAlert } from "@/lib/ai/safety";

const URGENCY_STYLE: Record<Urgency, string> = {
  stop: "bg-status-overdue/12 text-status-overdue-ink", today: "bg-status-urgent/12 text-status-urgent-ink",
  week: "bg-status-soon/15 text-status-soon-ink", routine: "bg-status-scheduled/12 text-status-scheduled-ink",
};

export function SafetyNotice({ alerts }: { alerts: Pick<SafetyAlert, "key" | "title" | "body">[] }) {
  if (alerts.length === 0) return null;
  return (
    <div role="alert" className="animate-fade-up rounded-[18px] bg-[#b91c1c] p-5 text-white">
      <p className="flex items-center gap-2.5 text-lg font-extrabold"><OctagonAlert className="size-6 shrink-0" aria-hidden /> Pare e chame ajuda</p>
      <ul className="mt-3 space-y-3">{alerts.map((a) => <li key={a.key}><b>{a.title}.</b> {a.body}</li>)}</ul>
    </div>
  );
}

function Items({ title, icon, items }: { title: string; icon: React.ReactNode; items: string[] }) {
  if (items.length === 0) return null;
  return <div><h4 className="flex items-center gap-2 text-sm font-bold">{icon} {title}</h4><ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] text-slate-600 marker:text-accent-500">{items.map((t, i) => <li key={i}>{t}</li>)}</ul></div>;
}

export function DiagnosisView({ d }: { d: Diagnosis }) {
  return (
    <div className="space-y-6">
      <div>
        <span className={`inline-flex rounded-full px-3 py-1.5 text-sm font-bold ${URGENCY_STYLE[d.urgency]}`}>{URGENCY_LABEL[d.urgency]}</span>
        <p className="mt-2 text-sm text-slate-500">{d.urgency_reason}</p>
        <p className="mt-3 text-[17px] leading-relaxed">{d.summary}</p>
      </div>
      {d.causes.length > 0 && (
        <div><h4 className="text-sm font-bold">Causas possíveis</h4>
          <ol className="mt-2 divide-y divide-slate-200 rounded-[14px] ring-1 ring-slate-200">{d.causes.map((c, i) => <li key={i} className="p-4"><p className="flex flex-wrap items-baseline justify-between gap-x-3"><b>{c.name}</b><span className="text-xs text-slate-500">{LIKELIHOOD_LABEL[c.likelihood]}</span></p><p className="mt-1 text-[15px] text-slate-600">{c.why}</p></li>)}</ol></div>
      )}
      <Items title="O que olhar com segurança (motor desligado e frio)" icon={<Eye className="size-4 text-brand-700" aria-hidden />} items={d.safe_checks} />
      <Items title="Pergunte à oficina" icon={<HelpCircle className="size-4 text-brand-700" aria-hidden />} items={d.workshop_questions} />
      <Items title="Ajuda saber também" icon={<Info className="size-4 text-brand-700" aria-hidden />} items={d.missing_info} />
      <p className="border-t border-slate-200 pt-4 text-sm text-slate-500">Texto gerado por inteligência artificial. Pode conter erros e não é diagnóstico: só a inspeção de um mecânico confirma a causa.</p>
    </div>
  );
}
