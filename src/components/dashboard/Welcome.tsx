"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { TwinShot } from "@/components/twin/TwinShot";
import type { VehicleType } from "@/lib/types";

const STEPS = [
  { title: "Todos os seus veículos", text: "Cadastre o veículo, informe os intervalos do manual e a última troca. O app calcula a próxima." },
  { title: "Avisos antes de vencer", text: "Troca de óleo, freios, revisões, licenciamento e seguro. O aviso chega por data ou por quilometragem, o que vier primeiro." },
  { title: "A oficina na palma da mão", text: "Agende, receba o orçamento, aprove item por item e converse com a oficina. Tudo fica no histórico do veículo." },
] as const;
const TYPES: VehicleType[] = ["car", "motorcycle", "truck", "jetski"];

/** Boas-vindas em 3 passos para quem ainda não cadastrou veículo. */
export function Welcome({ canAddVehicle }: { canAddVehicle: boolean }) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  return (
    <section aria-roledescription="carrossel" aria-label="Boas-vindas ao EasyCARe" className="card grid overflow-hidden md:grid-cols-[1.1fr_1fr]">
      <div className="bg-[radial-gradient(90%_80%_at_50%_45%,#16345c_0,#0a1729_100%)] relative flex min-h-64 items-end justify-center overflow-hidden px-6 pt-10 pb-6">
        <span className="num absolute top-5 left-5 rounded-md bg-white px-2 py-0.5 text-[15px] font-bold text-brand-950">{i + 1}/{STEPS.length}</span>
        <div key={i} className="w-full max-w-md animate-fade-up">
          {i === 0 && (
            <div className="grid grid-cols-2 gap-3">
              {TYPES.map((t) => <TwinShot key={t} type={t} tone="night" className="h-[92px] w-full" />)}
            </div>
          )}
          {i === 1 && (
            <ul className="space-y-2.5" aria-hidden>
              {[["bg-status-urgent", "Pastilhas de freio", "em 250 km"], ["bg-status-soon", "Troca de óleo", "em 12 dias"], ["bg-status-scheduled", "Licenciamento", "em 3 meses"]].map(([c, a, b]) => (
                <li key={a} className="flex items-center gap-3 rounded-[10px] bg-white/[0.07] px-4 py-3 text-white ring-1 ring-white/10">
                  <span className={`size-2.5 rounded-full ${c}`} /><span className="flex-1 font-semibold">{a}</span><span className="num text-sm text-[#7cc4f5]">{b}</span>
                </li>
              ))}
              <li className="text-center text-[13px] text-white/55">Exemplo ilustrativo</li>
            </ul>
          )}
          {i === 2 && (
            <div className="space-y-2.5 text-sm" aria-hidden>
              <div className="w-fit rounded-[16px_16px_16px_6px] bg-white px-3.5 py-2.5 text-brand-950">Seu orçamento está pronto.</div>
              <div className="rounded-xl bg-white/[0.07] p-4 text-white ring-1 ring-white/10">
                <div className="flex justify-between"><span>Óleo + filtro</span><span className="num">aprovado</span></div>
                <div className="mt-1 flex justify-between"><span>Alinhamento</span><span className="num text-white/60">recusado</span></div>
              </div>
              <div className="ml-auto w-fit rounded-[16px_16px_6px_16px] bg-accent-500 px-3.5 py-2.5 font-semibold text-brand-950">Pode fazer, obrigado!</div>
              <p className="text-center text-[13px] text-white/55">Exemplo ilustrativo</p>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-col p-6 sm:p-8">
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all duration-300 ${k === i ? "w-7 bg-brand-600" : "w-2 bg-slate-300"}`} />)}
        </div>
        <h2 className="mt-4 text-[32px] leading-[1.05] font-bold " aria-live="polite">{step.title}</h2>
        <p className="mt-3 text-base text-slate-600">{step.text}</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-8">
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} className={buttonClass("secondary", "w-12 px-0")} aria-label="Passo anterior"><ArrowLeft className="size-4" /></button>}
          {!last && <button type="button" onClick={() => setI(i + 1)} className={buttonClass("primary", "flex-1")}>Próximo <ArrowRight className="size-4" /></button>}
          {last && (canAddVehicle
            ? <Link href="/app/veiculos/novo" className={buttonClass("accent", "flex-1")}><Plus className="size-4" /> Cadastrar meu primeiro veículo</Link>
            : <p className="text-sm text-slate-500">Peça para quem gerencia a conta cadastrar o primeiro veículo.</p>)}
          {!last && canAddVehicle && <Link href="/app/veiculos/novo" className={buttonClass("ghost")}>Pular</Link>}
        </div>
      </div>
    </section>
  );
}
