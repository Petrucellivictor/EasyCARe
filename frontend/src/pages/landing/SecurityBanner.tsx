import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { Reveal } from '../../components/atoms/Reveal';

const POINTS = [
  {
    icon: Lock,
    title: 'Sessão protegida',
    description: 'Autenticação com tokens que se renovam automaticamente, sem expor suas credenciais.',
  },
  {
    icon: KeyRound,
    title: 'Acesso restrito por permissão',
    description: 'Cada oficina só visualiza os veículos com orçamento ou serviço vinculado a ela.',
  },
  {
    icon: ShieldCheck,
    title: 'Trilha de auditoria financeira',
    description: 'Todo registro de pagamento é preservado — nada é sobrescrito ou apagado silenciosamente.',
  },
];

export function SecurityBanner() {
  return (
    <section id="seguranca" className="bg-primary px-6 py-20">
      <div className="mx-auto max-w-container">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="text-h2 text-white">Segurança em cada camada</h2>
          <p className="text-body mt-3 text-white/80">
            Confiança não é só uma palavra — é como construímos cada parte do EasyCARe.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-8 sm:grid-cols-3">
          {POINTS.map((point, index) => (
            <Reveal key={point.title} delayMs={index * 100}>
              <div className="text-center sm:text-left">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 text-accent sm:mx-0">
                  <point.icon aria-hidden="true" className="h-6 w-6" />
                </div>
                <h3 className="text-h3 mt-4 text-white">{point.title}</h3>
                <p className="text-body mt-2 text-white/70">{point.description}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
