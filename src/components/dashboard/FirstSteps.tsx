import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import type { FirstStepsState } from "./first-steps";

/** Três passos até a primeira previsão. Some quando algum veículo já tem previsão. */
export function FirstSteps({ state, vehicleName }: { state: FirstStepsState; vehicleName?: string }) {
  const { vehicleId, intervalDone, lastDone, itemId } = state;
  const base = `/app/veiculos/${vehicleId}`;
  const steps = [
    { title: "Cadastre o veículo", text: vehicleId ? vehicleName : "Tipo, modelo e quilometragem ou horas de motor.", done: Boolean(vehicleId), href: "/app/veiculos/novo" },
    {
      title: "Informe o primeiro intervalo", text: "O valor está no manual do veículo, em km, horas de motor ou meses.", done: intervalDone,
      href: vehicleId ? `${base}?aba=manutencoes${itemId ? `&item=${itemId}#item-${itemId}` : ""}` : null,
    },
    {
      title: "Registre a última vez que foi feito", text: "Com a data e o uso do veículo, o app calcula a próxima.", done: lastDone,
      href: vehicleId ? `${base}/registrar${itemId ? `?item=${itemId}` : ""}` : null,
    },
  ];
  const done = steps.filter((s) => s.done).length;
  const current = steps.findIndex((s) => !s.done);
  return (
    <Card className="p-5 sm:p-6" role="region" aria-labelledby="primeiros-passos">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="primeiros-passos" className="text-lg font-bold">Primeiros passos</h2>
        <span className="text-sm text-slate-500"><span className="num">{done}</span> de <span className="num">{steps.length}</span> feitos</span>
      </div>
      <ol className="mt-3 grid gap-2 md:grid-cols-3">
        {steps.map((s, i) => {
          const body = (
            <>
              <span aria-hidden className={`num grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold ${s.done ? "bg-accent-50 text-accent-700" : i === current ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                {s.done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{s.title}{s.done && <span className="sr-only"> (feito)</span>}</span>
                <span className="block text-sm text-slate-500">{s.text}</span>
              </span>
            </>
          );
          const box = "flex h-full min-h-11 items-center gap-3 rounded-[10px] p-3 ring-1 ring-inset";
          return (
            <li key={s.title}>
              {s.done || !s.href
                ? <div className={`${box} ring-slate-200`}>{body}</div>
                : <Link href={s.href} className={`${box} transition-colors hover:bg-slate-50 ${i === current ? "ring-brand-500" : "ring-slate-200"}`}>{body}<ChevronRight className="size-4 shrink-0 text-slate-500" aria-hidden /></Link>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
