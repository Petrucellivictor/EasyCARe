import { CheckCircle2, ShieldCheck, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/atoms/Button';
import { Logo } from '../../components/atoms/Logo';

const TRUST_BADGES = [
  { icon: CheckCircle2, label: 'Grátis para proprietários' },
  { icon: ShieldCheck, label: 'Dados protegidos' },
  { icon: Zap, label: 'Sem burocracia' },
];

export function Hero() {
  return (
    <section className="relative overflow-hidden bg-primary-dark">
      <div
        aria-hidden="true"
        className="animate-blob-slow absolute -left-32 -top-32 h-96 w-96 rounded-full bg-accent/30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-blob-slow absolute -right-24 top-1/3 h-80 w-80 rounded-full bg-primary/40 blur-3xl [animation-delay:2s]"
      />

      <div className="relative mx-auto grid max-w-container gap-12 px-6 py-20 md:grid-cols-2 md:items-center md:py-28">
        <div>
          <span className="text-caption inline-flex items-center rounded-full bg-white/10 px-4 py-1.5 font-semibold text-accent-light">
            Prontuário digital do veículo
          </span>

          <h1 className="text-h1 mt-4 text-white md:text-5xl">
            Todo o histórico do seu veículo, sempre à mão.
          </h1>

          <p className="text-body mt-4 max-w-lg text-white/80">
            EasyCARe conecta proprietários e oficinas em um só lugar: histórico de manutenção,
            orçamentos claros e comunicação direta — com segurança de ponta a ponta.
          </p>

          <div className="mt-8 flex flex-wrap gap-4">
            <Button as={Link} to="/cadastro" variant="accent">
              Comece gratuitamente
            </Button>
            <Button as="a" href="#como-funciona" variant="outline">
              Ver como funciona
            </Button>
          </div>

          <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-3">
            {TRUST_BADGES.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2 text-caption text-white/80">
                <Icon aria-hidden="true" className="h-4 w-4 text-accent" />
                {label}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative hidden justify-self-center md:block">
          <div className="animate-float rounded-3xl bg-white/95 p-8 shadow-2xl">
            <Logo variant="full" className="h-64" />
          </div>
        </div>
      </div>
    </section>
  );
}
