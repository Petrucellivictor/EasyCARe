import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { TwinIdle } from "@/components/twin/TwinIdle";
import { TwinShot } from "@/components/twin/TwinShot";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col overflow-hidden bg-[radial-gradient(75%_50%_at_50%_68%,#17396a_0,#07111f_100%)] p-12 text-white lg:flex">
        <Link href="/" className="relative z-10"><Logo light /></Link>
        <div className="relative z-10 mt-[min(7vh,64px)] max-w-lg shrink-0">
          <h2 className="text-[46px] leading-none font-semibold">Seu veículo sempre um passo à frente da próxima manutenção.</h2>
          <ul className="mt-7 space-y-2.5 text-base text-[#c8d3e3]">
            <li>Planejamento por quilometragem e tempo, o que vencer primeiro.</li>
            <li>Alertas antecipados, sem notificações repetidas.</li>
            <li>Dados protegidos conforme a LGPD, com acesso controlado.</li>
          </ul>
        </div>
        {/* Ocupa o que sobra abaixo do texto: em janela baixa o veículo encolhe em vez de encostar nele. */}
        <div className="relative -mx-12 mt-4 -mb-12 min-h-44 flex-1"><TwinIdle className="absolute inset-0 size-full" /></div>
      </aside>
      <div className="flex min-h-dvh flex-col lg:min-h-0">
      {/* Celular: o veículo no topo e o formulário logo abaixo. */}
      <div className="relative h-52 shrink-0 overflow-hidden bg-[radial-gradient(70%_70%_at_75%_60%,#17396a_0,#07111f_100%)] px-5 pt-5 text-white lg:hidden">
        <Link href="/" className="relative z-10 inline-flex min-h-11 items-center"><Logo light /></Link>
        <p className="relative z-10 mt-1 max-w-44 text-[24px] leading-tight font-semibold">Seu veículo em dia, sem surpresas.</p>
        <TwinShot type="car" tone="night" yaw={0.8} className="absolute right-0 bottom-0 h-full w-[62%]" />
      </div>
      <main className="relative flex flex-1 items-start justify-center bg-surface px-5 pt-8 pb-10 lg:items-center lg:py-10">
        <div className="w-full max-w-sm animate-fade-up">
          {children}
        </div>
      </main>
      </div>
    </div>
  );
}
