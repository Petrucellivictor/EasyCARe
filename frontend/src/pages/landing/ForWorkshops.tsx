import { Link } from 'react-router-dom';
import { CalendarClock, LineChart, Users, Wrench } from 'lucide-react';
import { Button } from '../../components/atoms/Button';
import { Reveal } from '../../components/atoms/Reveal';

const BENEFITS = [
  { icon: Users, text: 'Clientes fiéis, com histórico completo de cada veículo atendido' },
  { icon: CalendarClock, text: 'Painel do dia com orçamentos pendentes e ordens em andamento' },
  { icon: LineChart, text: 'Cobrança transparente: você vê exatamente o que está sendo registrado' },
];

export function ForWorkshops() {
  return (
    <section id="para-oficinas" className="bg-surface-alt px-6 py-20">
      <div className="mx-auto grid max-w-container items-center gap-10 md:grid-cols-2">
        <Reveal>
          <span className="text-caption inline-flex items-center rounded-full bg-accent-light px-4 py-1.5 font-semibold text-accent-dark">
            Para oficinas
          </span>
          <h2 className="text-h2 mt-4 text-text">Menos ligação perdida, mais serviço fechado</h2>
          <p className="text-body mt-3 text-text-muted">
            Receba solicitações de orçamento organizadas, feche serviços com clareza e construa um
            histórico de confiança com cada cliente.
          </p>

          <ul className="mt-6 flex flex-col gap-4">
            {BENEFITS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary">
                  <Icon aria-hidden="true" className="h-4 w-4" />
                </span>
                <span className="text-body text-text">{text}</span>
              </li>
            ))}
          </ul>

          <Button as={Link} to="/cadastro" variant="primary" className="mt-8">
            Cadastrar minha oficina
          </Button>
        </Reveal>

        <Reveal delayMs={150} className="flex justify-center">
          <div className="flex aspect-square w-full max-w-sm items-center justify-center rounded-3xl bg-primary-dark p-10 shadow-xl">
            <Wrench aria-hidden="true" className="h-24 w-24 text-accent" />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
