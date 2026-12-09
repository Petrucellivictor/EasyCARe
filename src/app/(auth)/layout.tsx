import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ShieldCheck, Gauge, Bell } from "lucide-react";
import { Silhouette } from "@/components/vehicle/Silhouette";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-rail p-12 text-white lg:flex lg:flex-col">
        <Silhouette type="car" tone="night" className="pointer-events-none absolute right-[-12%] bottom-[42%] w-[78%] animate-fade-up opacity-80" />
        <Link href="/" className="relative"><Logo light /></Link>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-[36px] leading-[1.05] font-semibold tracking-[-0.03em]">Seu veículo sempre um passo à frente da próxima manutenção.</h2>
          <ul className="mt-8 space-y-4 text-sm text-white/80">
            <li className="flex gap-3"><Gauge className="size-5 shrink-0 text-[#8fa9ff]" /> Planejamento por quilometragem e tempo, o que vencer primeiro.</li>
            <li className="flex gap-3"><Bell className="size-5 shrink-0 text-[#8fa9ff]" /> Alertas antecipados, sem notificações repetidas.</li>
            <li className="flex gap-3"><ShieldCheck className="size-5 shrink-0 text-[#8fa9ff]" /> Dados protegidos conforme a LGPD, com acesso controlado.</li>
          </ul>
        </div>
      </aside>
      <main className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm animate-fade-up">
          <Link href="/" className="mb-8 inline-block lg:hidden"><Logo /></Link>
          {children}
        </div>
      </main>
    </div>
  );
}
