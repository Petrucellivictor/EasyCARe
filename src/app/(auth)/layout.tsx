import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { RoadBackdrop } from "@/components/vehicle/Road";
import { RoadVehicle } from "@/components/vehicle/RoadVehicle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden road-sky p-12 text-white lg:flex lg:flex-col">
        <Link href="/" className="relative z-10"><Logo light /></Link>
        <div className="relative z-10 mt-[10vh] max-w-lg">
          <h2 className="text-[46px] leading-none font-bold">Seu veículo sempre um passo à frente da próxima manutenção.</h2>
          <ul className="mt-7 space-y-2.5 text-base text-[#c8d3e3]">
            <li>Planejamento por quilometragem e tempo, o que vencer primeiro.</li>
            <li>Alertas antecipados, sem notificações repetidas.</li>
            <li>Dados protegidos conforme a LGPD, com acesso controlado.</li>
          </ul>
        </div>
        <RoadBackdrop />
        <div className="absolute bottom-[38px] left-10 w-[62%] max-w-[460px] animate-[drive-in_.9s_var(--ease-out-soft)_both]"><RoadVehicle type="car" /></div>
      </aside>
      <div className="flex min-h-dvh flex-col lg:min-h-0">
      {/* Celular: a estrada no topo e o formulário logo abaixo. */}
      <div className="relative h-52 shrink-0 overflow-hidden road-sky px-5 pt-5 text-white lg:hidden">
        <Link href="/" className="relative z-10 inline-flex min-h-11 items-center"><Logo light /></Link>
        <p className="relative z-10 mt-1 text-[24px] leading-tight font-bold">Seu veículo em dia, sem surpresas.</p>
        <RoadBackdrop low />
        <div className="absolute right-4 bottom-[22px] w-44 animate-[drive-in_.9s_var(--ease-out-soft)_both]"><RoadVehicle type="car" /></div>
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
