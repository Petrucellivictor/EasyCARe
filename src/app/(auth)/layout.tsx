import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ShieldCheck, Gauge, Bell } from "lucide-react";
import { Silhouette } from "@/components/vehicle/Silhouette";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="studio-night relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
        <Silhouette type="car" tone="night" className="pointer-events-none absolute right-[-12%] bottom-[42%] w-[78%] animate-fade-up opacity-80" />
        <Link href="/" className="relative"><Logo light /></Link>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-[36px] leading-[1.05] font-extrabold tracking-[-0.03em]">Seu veículo sempre um passo à frente da próxima manutenção.</h2>
          <ul className="mt-8 space-y-4 text-sm text-white/80">
            <li className="flex gap-3"><Gauge className="size-5 shrink-0 text-[#2ec4b6]" /> Planejamento por quilometragem e tempo, o que vencer primeiro.</li>
            <li className="flex gap-3"><Bell className="size-5 shrink-0 text-[#2ec4b6]" /> Alertas antecipados, sem notificações repetidas.</li>
            <li className="flex gap-3"><ShieldCheck className="size-5 shrink-0 text-[#2ec4b6]" /> Dados protegidos conforme a LGPD, com acesso controlado.</li>
          </ul>
        </div>
      </aside>
      <div className="flex min-h-dvh flex-col lg:min-h-0">
      {/* Celular: faixa marinho com a marca e a ilustração, formulário em folha clara por cima. */}
      <div className="studio-night relative h-56 shrink-0 overflow-hidden px-5 pt-6 text-white lg:hidden">
        <Link href="/" className="inline-flex min-h-11 items-center"><Logo light /></Link>
        <p className="mt-6 max-w-[14rem] text-[22px] leading-tight font-extrabold tracking-[-0.02em]">Seu veículo em dia, sem surpresas.</p>
        <Silhouette type="car" tone="night" className="pointer-events-none absolute right-[-14%] bottom-8 w-[70%] animate-fade-up" />
      </div>
      <main className="relative -mt-6 flex flex-1 items-start justify-center rounded-t-[26px] bg-surface px-5 pt-8 pb-10 lg:mt-0 lg:items-center lg:rounded-none lg:py-10">
        <div className="w-full max-w-sm animate-fade-up">
          {children}
        </div>
      </main>
      </div>
    </div>
  );
}
