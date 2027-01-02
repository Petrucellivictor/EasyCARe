import { Check, LockKeyhole } from "lucide-react";
import { FEATURE_INFO, type FleetFeature } from "@/lib/fleet/features";
import { TwinShot } from "@/components/twin/TwinShot";
import { LinkButton } from "@/components/ui/primitives";
import type { OrgRole } from "@/lib/types";

/** Explica o que o recurso faz, em que plano está e quem pode contratar. */
export function UpgradePanel({ feature, planName, role }: { feature: FleetFeature; planName: string | null | undefined; role: OrgRole }) {
  const f = FEATURE_INFO[feature];
  const canBuy = role === "owner" || role === "admin";
  return (
    <section className="animate-fade-up overflow-hidden rounded-xl bg-rail text-white">
      <div className="grid gap-8 p-6 sm:p-9 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-semibold text-[#7cc4f5] ring-1 ring-white/10"><LockKeyhole className="size-3.5" aria-hidden /> Disponível em {f.plans}</p>
          <h2 className="mt-4 text-[26px] leading-tight font-bold  sm:text-[32px]">{f.title}</h2>
          <p className="mt-3 max-w-xl text-[15px] text-white/70">{f.description}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
            {canBuy ? <LinkButton href="/app/assinatura" variant="accent">Comparar planos</LinkButton>
              : <p className="text-sm text-white/70">Peça ao titular ou a um administrador da conta para mudar o plano.</p>}
            <span className="text-sm text-white/60">Plano atual: {planName ?? "Gratuito"}</span>
          </div>
        </div>
        <div>
        <div aria-hidden className="mb-3 flex items-end">
          {(["pickup", "truck", "van"] as const).map((t, k) => <TwinShot key={t} type={t} tone="night" solid={k !== 1} className={k === 1 ? "h-36 min-w-0 flex-[1.5]" : "h-24 min-w-0 flex-1"} />)}
        </div>
        <ul className="space-y-3 rounded-xl bg-white/[0.05] p-5 ring-1 ring-white/10">
          {f.points.map((p) => (
            <li key={p} className="flex gap-3 text-[15px] text-white/85"><Check className="mt-0.5 size-5 shrink-0 text-[#2ec4b6]" aria-hidden /> {p}</li>
          ))}
        </ul>
        </div>
      </div>
    </section>
  );
}

/** Versão curta, para um recurso a mais dentro de uma tela que já funciona. */
export function UpgradeHint({ feature }: { feature: FleetFeature }) {
  const f = FEATURE_INFO[feature];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed border-slate-300 bg-panel/60 px-5 py-4">
      <LockKeyhole className="size-5 shrink-0 text-brand-700" aria-hidden />
      <p className="min-w-52 flex-1 text-sm text-slate-600"><b className="text-ink">{f.title}.</b> {f.description} Disponível em {f.plans}.</p>
      <LinkButton href="/app/assinatura" variant="secondary">Ver planos</LinkButton>
    </div>
  );
}
