import Link from "next/link";
import { connection } from "next/server";
import { Store, Tag } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { RoadBackdrop, SIGN_CLASS, SignPost, signStyle, SignText } from "@/components/vehicle/Road";
import { RoadVehicle } from "@/components/vehicle/RoadVehicle";

const EXAMPLE = [["Óleo e filtro", "em 700 km", "soon"], ["Alinhamento", "em 1.800 km", "scheduled"], ["Pastilhas de freio", "em 3.800 km", "ok"]] as const;
const FEATURES = [
  { title: "Km e tempo, o que vier primeiro", text: "O EasyCARe cruza o intervalo do manual, a sua média semanal e o histórico para prever a data estimada de cada manutenção." },
  { title: "Alertas sem excesso", text: "Avisos 30, 20, 15, 7 e 1 dia antes, no dia e por proximidade de quilometragem. Nunca duas vezes para o mesmo ciclo." },
  { title: "Prontuário digital", text: "Cada serviço com data, km, valores, peças, garantia e anexos. Nada é apagado: correções ficam registradas." },
  { title: "Documentos protegidos", text: "Notas fiscais, laudos e garantias em armazenamento privado, com links temporários e controle de acesso." },
  { title: "Família e frotas", text: "Do carro de casa a frotas com dezenas de caminhões e ônibus, com papéis e permissões por pessoa." },
  { title: "Segurança e LGPD", text: "Isolamento de dados por conta no banco, verificação em duas etapas, auditoria e portabilidade dos seus dados." },
];

export default async function Home() {
  await connection(); // página gerada na visita, para receber o nonce da política de conteúdo
  return (
    <main>
      <section className="relative overflow-hidden road-sky text-white">
        <div className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 lg:pt-20">
          <div className="max-w-3xl animate-fade-up">
            <h1 className="text-[44px] leading-none font-bold sm:text-[64px] lg:text-[76px]">Saiba quando seu veículo precisa de manutenção.</h1>
            <p className="mt-6 max-w-xl text-lg text-[#c8d3e3]">Informe os intervalos do manual, a quilometragem e os últimos serviços. O EasyCARe calcula a previsão e avisa antes de vencer. Para carro, moto, picape, van, caminhão e ônibus.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/cadastro" className={buttonClass("accent", "h-12 px-6 text-base")}>Começar grátis</Link>
              <Link href="/entrar" className="inline-flex h-12 items-center rounded-[10px] px-6 text-base font-semibold text-white ring-1 ring-white/30 transition-colors ring-inset hover:bg-white/10">Já tenho conta</Link>
              <p className="text-[15px] text-[#c8d3e3] sm:ml-2">Grátis para até 2 veículos. Sem cartão.</p>
            </div>
          </div>
        </div>
        <div className="relative mt-8 h-[250px] sm:h-[330px]">
          <RoadBackdrop />
          <div aria-hidden className="absolute inset-x-4 bottom-[30px] mx-auto flex max-w-6xl items-end gap-4 sm:inset-x-6 sm:bottom-[38px] sm:gap-10">
            <div className="w-[190px] shrink-0 animate-[drive-in_.9s_var(--ease-out-soft)_both] sm:w-[320px] lg:w-[420px]"><RoadVehicle type="car" /></div>
            <div className="mb-[46px] flex min-w-0 flex-1 items-end justify-evenly gap-6 sm:mb-[58px]">
              {EXAMPLE.map(([name, due, status], i) => (
                <div key={name} className={`flex w-full max-w-52 flex-col items-center ${i === 1 ? "max-md:hidden" : i === 2 ? "max-lg:hidden" : ""}`}>
                  <span className={SIGN_CLASS} style={signStyle(status)}><SignText name={name} due={due} /></span><SignPost />
                </div>
              ))}
            </div>
          </div>
          <p className="absolute top-0 left-4 text-[13px] text-[#c8d3e3] sm:left-auto sm:right-6">Ilustração com valores de exemplo</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <h2 className="max-w-2xl text-[34px] leading-[1.05] font-bold sm:text-[44px]">A conta que o manual pede e ninguém faz.</h2>
        <ol className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-3">
          {[["Intervalo com fonte", "Troca de óleo a cada 10.000 km ou 12 meses, por exemplo, como está no manual do seu modelo. O app não inventa valores."],
            ["Seu uso real", "Com 400 km por semana, os próximos 10.000 km chegam em cerca de 25 semanas."],
            ["O primeiro limite vence", "25 semanas vêm antes de 12 meses, então a manutenção vence por quilometragem. Registrou o serviço? O ciclo recomeça."]].map(([t, d], i) => (
            <li key={t} className="border-t-4 border-brand-600 pt-4">
              <h3 className="text-[24px] font-bold"><span className="num mr-2 text-accent-600">{i + 1}</span>{t}</h3><p className="mt-2 text-base text-slate-600">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-slate-200 bg-panel">
        <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-8 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.5fr] lg:py-24">
          <h2 className="text-[34px] leading-[1.05] font-bold sm:text-[44px]">Manutenção em dia evita falhas e preserva o valor do veículo.</h2>
          <dl className="divide-y divide-slate-200">
            {FEATURES.map(({ title, text }) => (
              <div key={title} className="grid gap-x-8 gap-y-1 py-5 first:pt-0 sm:grid-cols-[200px_1fr]"><dt className="font-display text-xl leading-tight font-semibold">{title}</dt><dd className="text-base text-slate-600">{text}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <h2 className="text-[34px] leading-[1.05] font-bold sm:text-[44px]">Planos para cada garagem</h2>
        <ul className="card mt-8 divide-y divide-slate-200">
          {[["Gratuito", "Até 2 veículos", "Planejamento, alertas, histórico e documentos."], ["Família", "3 a 9 veículos", "Até 10 pessoas na mesma conta, com permissões."],
            ["Frota", "10 a 50 veículos", "Painel de frota, motoristas e exportação de relatórios."], ["Frota Pro", "51 a 200 veículos", "Indicadores, auditoria, integrações e API."]].map(([n, l, d]) => (
            <li key={n} className="grid items-baseline gap-x-8 gap-y-1 px-5 py-5 sm:grid-cols-[150px_190px_1fr] sm:px-7"><h3 className="text-2xl font-bold">{n}</h3><span className="num text-lg font-semibold text-brand-700">{l}</span><p className="text-base text-slate-600">{d}</p></li>
          ))}
        </ul>
      </section>

      <section className="border-t border-slate-200 bg-panel py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="max-w-2xl text-[34px] leading-[1.05] font-bold sm:text-[44px]">Da revisão à venda, no mesmo lugar.</h2>
          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            <article className="flex flex-col rounded-2xl bg-rail p-6 text-white sm:p-8">
              <Store className="size-7 text-[#2ec4b6]" aria-hidden />
              <h3 className="mt-5 text-2xl font-bold ">Oficinas conectadas</h3>
              <p className="mt-3 text-white/70">Agende com oficinas aprovadas pela equipe, aprove o orçamento item por item e converse pelo app. O serviço entregue entra sozinho no histórico do veículo.</p>
              <p className="mt-3 text-white/70">Para a oficina: agenda, ordens de serviço, checklist de entrada e saída e relatórios.</p>
              <div className="mt-auto pt-7"><Link href="/cadastro" className="inline-flex min-h-11 items-center rounded-[10px] px-5 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/10">Criar conta</Link></div>
            </article>
            <article className="flex flex-col rounded-2xl bg-accent-50 p-6 sm:p-8">
              <Tag className="size-7 text-accent-600" aria-hidden />
              <h3 className="mt-5 text-2xl font-bold ">Classificados com histórico</h3>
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
