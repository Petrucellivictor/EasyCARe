import { BellRing, Camera, ClipboardList, Wallet, type LucideIcon } from 'lucide-react';
import { Carousel } from '../../components/molecules/Carousel';
import { Reveal } from '../../components/atoms/Reveal';

interface Highlight {
  icon: LucideIcon;
  title: string;
  description: string;
  tint: 'primary' | 'accent';
}

const HIGHLIGHTS: Highlight[] = [
  {
    icon: ClipboardList,
    title: 'Ordens de serviço organizadas',
    description:
      'A oficina registra cada etapa do serviço — peças, mão de obra e valor final — e você acompanha tudo em tempo real.',
    tint: 'primary',
  },
  {
    icon: Wallet,
    title: 'Custo total sem surpresas',
    description:
      'O valor combinado é o valor cobrado. Nada de taxas escondidas ou cobranças fora do que foi aprovado.',
    tint: 'accent',
  },
  {
    icon: BellRing,
    title: 'Alertas de manutenção preventiva',
    description:
      'Receba um aviso quando a próxima troca de óleo ou revisão estiver chegando, por tempo ou quilometragem.',
    tint: 'primary',
  },
  {
    icon: Camera,
    title: 'Fotos e documentos guardados',
    description: 'Notas fiscais, garantias e fotos do veículo ficam anexados ao histórico, prontos quando precisar.',
    tint: 'accent',
  },
];

function HighlightSlide({ icon: Icon, title, description, tint }: Highlight) {
  const tintClasses =
    tint === 'primary' ? 'bg-primary-light text-primary' : 'bg-accent-light text-accent';

  return (
    <div className="flex flex-col items-center gap-4 bg-surface px-8 py-14 text-center sm:px-16">
      <div className={`flex h-16 w-16 items-center justify-center rounded-2xl ${tintClasses}`}>
        <Icon aria-hidden="true" className="h-8 w-8" />
      </div>
      <h3 className="text-h2 text-text">{title}</h3>
      <p className="text-body max-w-xl text-text-muted">{description}</p>
    </div>
  );
}

export function HighlightsCarousel() {
  return (
    <section className="mx-auto max-w-container px-6 py-20">
      <Reveal className="mx-auto max-w-2xl text-center">
        <h2 className="text-h2 text-text">O que você ganha com o EasyCARe</h2>
      </Reveal>

      <Reveal delayMs={100} className="mt-10">
        <Carousel
          label="Destaques do EasyCARe"
          slides={HIGHLIGHTS.map((highlight) => (
            <HighlightSlide key={highlight.title} {...highlight} />
          ))}
        />
      </Reveal>
    </section>
  );
}
