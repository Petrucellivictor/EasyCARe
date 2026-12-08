import Link from "next/link";
import { Bell, CalendarClock, FileText, Gauge, ShieldCheck, Store, Truck, Users, Wrench, ScrollText, Tag } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/maintenance/status";

const FEATURES = [
  { icon: Gauge, title: "Km e tempo, o que vier primeiro", text: "O motor do EasyCARe cruza o intervalo do fabricante, a sua média semanal e o histórico para prever a data exata de cada manutenção." },
  { icon: Bell, title: "Alertas sem excesso", text: "Avisos 30, 20, 15, 7 e 1 dia antes, no dia e por proximidade de quilometragem. Nunca duas vezes para o mesmo ciclo." },
  { icon: ScrollText, title: "Prontuário digital", text: "Cada serviço com data, km, valores, peças, garantia e anexos. Nada é apagado: correções ficam registradas." },
  { icon: FileText, title: "Documentos protegidos", text: "Notas fiscais, laudos e garantias em armazenamento privado, com links temporários e controle de acesso." },
  { icon: Users, title: "Família e frotas", text: "Do carro de casa a frotas com dezenas de caminhões e ônibus, com papéis e permissões por pessoa." },
  { icon: ShieldCheck, title: "Segurança e LGPD", text: "Isolamento de dados por conta no banco, verificação em duas etapas, auditoria e portabilidade dos seus dados." },
];

export default function Home() {
  return (
    <main>
      <section className="relative overflow-hidden bg-brand-950 text-white">
        <div className="pointer-events-none absolute -top-40 right-0 size-[600px] rounded-full bg-brand-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[480px] rounded-full bg-accent-600/20 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-28">
          <div className="animate-fade-up">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-200 ring-1 ring-white/15">Carros · motos · picapes · vans · caminhões · ônibus</p>
            <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">Saiba exatamente quando seu veículo precisa de manutenção.</h1>
            <p className="mt-6 max-w-xl text-lg text-white/75">EasyCARe transforma o manual do fabricante, a sua quilometragem e o histórico de serviços em um plano preventivo personalizado, com alertas antecipados.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/cadastro" className={buttonClass("accent", "h-12 px-6 text-base")}>Começar grátis</Link>
              <Link href="/entrar" className={buttonClass("secondary", "h-12 px-6 text-base")}>Já tenho conta</Link>
            </div>
            <p className="mt-4 text-sm text-white/60">Grátis para até 2 veículos. Sem cartão.</p>
          </div>
          <div className="animate-fade-up [animation-delay:120ms]" aria-hidden>
            <div className="rounded-3xl bg-white/5 p-3 ring-1 ring-white/10 backdrop-blur">
              <div className="rounded-2xl bg-white p-5 text-ink shadow-2xl">
                <div className="flex items-center justify-between"><div><div className="text-xs text-slate-500">Ilustração</div><div className="font-semibold">Plano de manutenção</div></div><Wrench className="size-5 text-brand-600" /></div>
                <ul className="mt-4 divide-y divide-slate-100 text-sm">
                  {([["Troca de óleo do motor", "em 12 dias · faltam 680 km", "urgent"], ["Pastilhas de freio", "em 28 dias", "soon"], ["Fluido de arrefecimento", "em 47 dias", "scheduled"], ["Correia dentada", "em 9 meses", "ok"]] as const).map(([n, d, s]) => (
                    <li key={n} className="flex items-center justify-between gap-3 py-3"><div><div className="font-medium">{n}</div><div className="num text-xs text-slate-500">{d}</div></div><StatusBadge status={s} /></li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight">Manutenção preventiva evita falhas, reduz custos e preserva o valor do seu veículo.</h2>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-slate-200 p-6">
              <div className="mb-4 grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon className="size-5" /></div>
              <h3 className="font-semibold">{title}</h3><p className="mt-2 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-surface py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight">Como o cálculo funciona</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[["1", "Intervalo com fonte", "Ex.: troca de óleo a cada 10.000 km ou 12 meses, conforme o manual do seu modelo. Sem valores inventados."],
              ["2", "Seu uso real", "Com 400 km por semana (~57 km/dia), os próximos 10.000 km chegam em cerca de 25 semanas."],
              ["3", "O primeiro limite vence", "Como 25 semanas vêm antes de 12 meses, a manutenção vence por quilometragem. Registrou o serviço? O ciclo recomeça."]].map(([n, t, d]) => (
              <div key={n} className="card p-6"><div className="num text-3xl font-semibold text-brand-600">{n}</div><h3 className="mt-3 font-semibold">{t}</h3><p className="mt-2 text-sm text-slate-600">{d}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="text-3xl font-semibold tracking-tight">Planos para cada garagem</h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[["Gratuito", "Até 2 veículos", "Planejamento, alertas, histórico e documentos."], ["Família", "3 a 9 veículos", "Compartilhamento entre membros e relatórios de gastos."],
            ["Frota", "10 a 50 veículos", "Painel de frota, motoristas e exportação de relatórios."], ["Frota Pro", "51+ veículos", "Indicadores, auditoria, integrações e API."]].map(([n, l, d]) => (
            <div key={n} className="rounded-2xl border border-slate-200 p-6"><h3 className="font-semibold">{n}</h3><div className="num mt-1 text-sm text-brand-700">{l}</div><p className="mt-3 text-sm text-slate-600">{d}</p></div>
          ))}
        </div>
      </section>

      <section className="border-t border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-xl font-semibold">Em desenvolvimento</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">Próximas etapas do EasyCARe, já previstas na arquitetura:</p>
          <div className="mt-6 flex flex-wrap gap-3 text-sm text-slate-700">
            {[[Store, "EasyCARe Oficina: agenda, OS, checklists e garantias"], [CalendarClock, "Agendamento e chat com oficinas"], [Tag, "Classificados com histórico de manutenção"], [Truck, "Km automática por GPS e OBD-II"]].map(([Icon, t]) => {
              const I = Icon as typeof Store;
              return <span key={String(t)} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5"><I className="size-4" />{String(t)}</span>;
            })}
          </div>
        </div>
      </section>
    </main>
  );
}
