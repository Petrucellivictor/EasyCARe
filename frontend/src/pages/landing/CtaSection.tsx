import { Link } from 'react-router-dom';
import { Button } from '../../components/atoms/Button';
import { Reveal } from '../../components/atoms/Reveal';

export function CtaSection() {
  return (
    <section className="bg-primary-dark px-6 py-20">
      <Reveal className="mx-auto max-w-2xl text-center">
        <h2 className="text-h1 text-white">Comece a organizar o cuidado do seu carro hoje</h2>
        <p className="text-body mt-4 text-white/80">
          Gratuito para proprietários. Cadastre-se em poucos minutos.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Button as={Link} to="/cadastro" variant="accent">
            Sou proprietário de veículo
          </Button>
          <Button as={Link} to="/cadastro" variant="outline">
            Sou oficina mecânica
          </Button>
        </div>
      </Reveal>
    </section>
  );
}
