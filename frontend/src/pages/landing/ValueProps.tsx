import { FileCheck2, History, MessageCircle, ShieldCheck } from 'lucide-react';
import { Reveal } from '../../components/atoms/Reveal';
import { FeatureCard } from '../../components/molecules/FeatureCard';

const FEATURES = [
  {
    icon: History,
    title: 'Histórico completo',
    description:
      'Todos os serviços, valores e datas do seu veículo reunidos em um só lugar, sempre que precisar consultar.',
  },
  {
    icon: FileCheck2,
    title: 'Orçamentos transparentes',
    description: 'Compare valores e aprove com um clique, com total clareza antes de autorizar o serviço.',
  },
  {
    icon: MessageCircle,
    title: 'Comunicação direta',
    description: 'Fale com a oficina e acompanhe o andamento do serviço sem sair da plataforma.',
  },
  {
    icon: ShieldCheck,
    title: 'Segurança de dados',
    description: 'Autenticação segura e controle total sobre quem acessa as informações do seu veículo.',
  },
];

export function ValueProps() {
  return (
    <section className="mx-auto max-w-container px-6 py-20">
      <Reveal className="mx-auto max-w-2xl text-center">
        <h2 className="text-h2 text-text">Feito para dar tranquilidade a quem cuida do carro</h2>
        <p className="text-body mt-3 text-text-muted">
          Menos papel, menos ligação perdida, mais controle sobre a manutenção do seu veículo.
        </p>
      </Reveal>

      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((feature, index) => (
          <Reveal key={feature.title} delayMs={index * 100}>
            <FeatureCard {...feature} />
          </Reveal>
        ))}
      </div>
    </section>
  );
}
