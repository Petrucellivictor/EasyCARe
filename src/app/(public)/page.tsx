import Link from "next/link";
import { connection } from "next/server";
import { Bell, FileText, Gauge, ShieldCheck, Store, Users, ScrollText, Tag } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { MaintenanceRoad } from "@/components/maintenance/MaintenanceRoad";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { Odometer } from "@/components/vehicle/Odometer";
import { Plate } from "@/components/vehicle/Plate";

const FEATURES = [
  { icon: Gauge, title: "Km e tempo, o que vier primeiro", text: "O motor do EasyCARe cruza o intervalo do fabricante, a sua média semanal e o histórico para prever a data exata de cada manutenção." },
  { icon: Bell, title: "Alertas sem excesso", text: "Avisos 30, 20, 15, 7 e 1 dia antes, no dia e por proximidade de quilometragem. Nunca duas vezes para o mesmo ciclo." },
  { icon: ScrollText, title: "Prontuário digital", text: "Cada serviço com data, km, valores, peças, garantia e anexos. Nada é apagado: correções ficam registradas." },
  { icon: FileText, title: "Documentos protegidos", text: "Notas fiscais, laudos e garantias em armazenamento privado, com links temporários e controle de acesso." },
  { icon: Users, title: "Família e frotas", text: "Do carro de casa a frotas com dezenas de caminhões e ônibus, com papéis e permissões por pessoa." },
  { icon: ShieldCheck, title: "Segurança e LGPD", text: "Isolamento de dados por conta no banco, verificação em duas etapas, auditoria e portabilidade dos seus dados." },
];

export default async function Home() {
  await connection(); // página gerada na visita, para receber o nonce da política de conteúdo
  return (
    <main>
      <section className="relative overflow-hidden bg-rail text-white">
        <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-14 sm:px-6 lg:pt-24">
          <div className="grid items-end gap-10 lg:grid-cols-[1.15fr_1fr]">
            <div className="animate-fade-up">
              <p className="mb-5 text-sm font-medium text-[#2ec4b6]">Carros, motos, picapes, vans, caminhões e ônibus</p>
              <h1 className="text-[40px] leading-[1.03] font-extrabold tracking-[-0.035em] sm:text-[56px] lg:text-[64px]">Saiba exatamente quando seu veículo precisa de manutenção.</h1>
              <p className="mt-6 max-w-xl text-lg text-white/70">O EasyCARe transforma o manual do fabricante, a sua quilometragem e o histórico de serviços em um plano preventivo personalizado, com alertas antecipados.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/cadastro" className={buttonClass("accent", "h-12 px-6 text-base")}>Começar grátis</Link>
                <Link href="/entrar" className="inline-flex h-12 items-center rounded-[13px] px-6 text-base font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/10">Já tenho conta</Link>
              </div>
              <p className="mt-4 text-sm text-white/55">Grátis para até 2 veículos. Sem cartão.</p>
            </div>
            <div className="relative flex animate-fade-up flex-col lg:block lg:h-[260px] [animation-delay:120ms]" aria-hidden>
              <Silhouette type="car" tone="night" className="mx-auto w-full max-w-[520px] lg:absolute lg:right-0 lg:bottom-0" />
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 max-lg:order-first lg:absolute lg:top-0 lg:left-0 lg:mb-0">
                <Plate plate="ABC1D23" />
                <Odometer km={48200} className="text-[30px]" />
              </div>
            </div>
          </div>
          <div className="mt-12 animate-fade-up rounded-[24px] bg-white/[0.04] p-5 ring-1 ring-white/10 [animation-delay:240ms] sm:p-6">
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2"><span className="text-lg font-semibold">Estrada da manutenção</span><span className="text-sm text-white/55">Ilustração com valores de exemplo</span></div>
            <MaintenanceRoad tone="night" currentKm={48200} weeklyKm={400}
              stops={[{ key: "a", name: "Óleo + filtro", dueKm: 48900, status: "soon" }, { key: "b", name: "Pastilhas de freio", dueKm: 52000, status: "ok" }, { key: "c", name: "Alinhamento", dueKm: 50000, status: "scheduled" }]} />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="max-w-2xl text-[32px] leading-[1.1] font-bold tracking-[-0.03em]">Manutenção preventiva evita falhas, reduz custos e preserva o valor do seu veículo.</h2>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="card card-hover p-6">
              <div className="mb-4 grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200"><Icon className="size-5" /></div>
              <h3 className="font-bold">{title}</h3><p className="mt-2 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-surface py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight">Como o cálculo funciona</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[["1", "Intervalo com fonte", "Ex.: troca de óleo a cada 10.000 km ou 12 meses, conforme o manual do seu modelo. Sem valores inventados."],
              ["2", "Seu uso real", "Com 400 km por semana (~57 km/dia), os próximos 10.000 km chegam em cerca de 25 semanas."],
              ["3", "O primeiro limite vence", "Como 25 semanas vêm antes de 12 meses, a manutenção vence por quilometragem. Registrou o serviço? O ciclo recomeça."]].map(([n, t, d]) => (
              <div key={n} className="card p-6"><div className="num text-3xl font-semibold text-brand-700">{n}</div><h3 className="mt-3 font-bold">{t}</h3><p className="mt-2 text-sm text-slate-600">{d}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight">Planos para cada garagem</h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[["Gratuito", "Até 2 veículos", "Planejamento, alertas, histórico e documentos."], ["Família", "3 a 9 veículos", "Compartilhamento entre membros e relatórios de gastos."],
            ["Frota", "10 a 50 veículos", "Painel de frota, motoristas e exportação de relatórios."], ["Frota Pro", "51+ veículos", "Indicadores, auditoria, integrações e API."]].map(([n, l, d]) => (
            <div key={n} className="card card-hover p-6"><h3 className="font-bold">{n}</h3><div className="num mt-1 text-sm text-brand-700">{l}</div><p className="mt-3 text-sm text-slate-600">{d}</p></div>
          ))}
        </div>
      </section>

      <section className="border-t border-slate-200 bg-panel py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="max-w-2xl text-[32px] leading-[1.1] font-bold tracking-[-0.03em]">Da revisão à venda, no mesmo lugar.</h2>
          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            <article className="flex flex-col rounded-[24px] bg-rail p-6 text-white sm:p-8">
              <Store className="size-7 text-[#2ec4b6]" aria-hidden />
              <h3 className="mt-5 text-2xl font-extrabold tracking-[-0.02em]">Oficinas conectadas</h3>
              <p className="mt-3 text-white/70">Agende com oficinas aprovadas pela equipe, aprove o orçamento item por item e converse pelo app. O serviço entregue entra sozinho no histórico do veículo.</p>
              <p className="mt-3 text-white/70">Para a oficina: agenda, ordens de serviço, checklist de entrada e saída e relatórios.</p>
              <div className="mt-auto pt-7"><Link href="/cadastro" className="inline-flex min-h-11 items-center rounded-[14px] px-5 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/10">Criar conta</Link></div>
            </article>
            <article className="flex flex-col rounded-[24px] bg-accent-50 p-6 sm:p-8">
              <Tag className="size-7 text-accent-600" aria-hidden />
              <h3 className="mt-5 text-2xl font-extrabold tracking-[-0.02em]">Classificados com histórico</h3>
              <p className="mt-3 text-slate-700">Cada anúncio só vai ao ar depois que a equipe analisa os documentos do veículo. Quando o dono autoriza, você vê quantas manutenções foram feitas e com que regularidade.</p>
              <p className="mt-3 text-sm text-slate-600">A análise é documental. Não é uma consulta oficial ao Detran e não substitui a vistoria.</p>
              <div className="mt-auto pt-7"><Link href="/anuncios" className={buttonClass("primary")}>Ver anúncios</Link></div>
            </article>
          </div>
        </div>
      </section>
    </main>
  );
}
