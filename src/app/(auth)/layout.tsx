import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ShieldCheck, Gauge, Bell } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-brand-950 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -right-32 -top-32 size-[520px] rounded-full bg-brand-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[420px] rounded-full bg-accent-600/20 blur-3xl" />
        <Link href="/" className="relative"><Logo light /></Link>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Seu veículo sempre um passo à frente da próxima manutenção.</h2>
          <ul className="mt-8 space-y-4 text-sm text-white/80">
            <li className="flex gap-3"><Gauge className="size-5 shrink-0 text-brand-300" /> Planejamento por quilometragem e tempo, o que vencer primeiro.</li>
            <li className="flex gap-3"><Bell className="size-5 shrink-0 text-brand-300" /> Alertas antecipados, sem notificações repetidas.</li>
            <li className="flex gap-3"><ShieldCheck className="size-5 shrink-0 text-brand-300" /> Dados protegidos conforme a LGPD, com acesso controlado.</li>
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
