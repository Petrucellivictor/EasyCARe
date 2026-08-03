import { Car, CheckCircle2, History, Search } from 'lucide-react';
import { Reveal } from '../../components/atoms/Reveal';

const STEPS = [
  { icon: Car, title: 'Cadastre seu veículo', description: 'Dados básicos e você já tem um prontuário digital.' },
  {
    icon: Search,
    title: 'Escolha uma oficina e peça orçamento',
    description: 'Solicite o orçamento direto pela plataforma, sem ligações.',
  },
  {
    icon: CheckCircle2,
    title: 'Aprove e acompanhe o serviço',
    description: 'Veja o valor antes de autorizar e acompanhe o andamento em tempo real.',
  },
  {
    icon: History,
    title: 'Consulte o histórico quando quiser',
    description: 'Todo serviço realizado fica registrado, para sempre disponível.',
  },
];

export function HowItWorks() {
  return (
    <section id="como-funciona" className="bg-surface-alt px-6 py-20">
      <div className="mx-auto max-w-container">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="text-h2 text-text">Como funciona</h2>
          <p className="text-body mt-3 text-text-muted">
            Do cadastro ao histórico completo, em quatro passos simples.
          </p>
        </Reveal>

        <ol className="mt-14 grid gap-10 md:grid-cols-4">
          {STEPS.map((step, index) => (
            <Reveal key={step.title} delayMs={index * 100}>
              <li className="relative flex flex-col items-center text-center">
                {index < STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 top-6 hidden h-0.5 w-full bg-border md:block"
                  />
                )}
                <span className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full bg-primary font-bold text-white">
                  {index + 1}
                </span>
                <step.icon aria-hidden="true" className="mt-4 h-6 w-6 text-accent" />
                <h3 className="text-h3 mt-3 text-text">{step.title}</h3>
                <p className="text-body mt-2 text-text-muted">{step.description}</p>
              </li>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
